import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import {
  PALETTE_OPTIONS,
  SIMULATOR_ADDONS,
  SIMULATOR_FORMATS,
  SIMULATOR_STEMS,
} from '../data/catalog';
import { copy } from '../data/translations';
import {
  CalculatorConfig,
  CalculatorPiece,
  CartItem,
  CrmLead,
  CurrencyCode,
  Language,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface PriceSimulatorProps {
  language: Language;
  currency: CurrencyCode;
  publishedCalculator: CalculatorConfig;
  onSendEstimateToCrm: (lead: CrmLead) => void;
  onOpenCrm: () => void;
}

const PRESETS: Record<
  string,
  { formatId: string; paletteId: string; stems: Record<string, number> }
> = {
  sunset: {
    formatId: 'bloom-box',
    paletteId: 'sunset-reverie',
    stems: {
      'garden-rose': 4,
      ranunculus: 4,
      lisianthus: 3,
      chamomile: 3,
      eucalyptus: 4,
    },
  },
  ivory: {
    formatId: 'ceramic-vase',
    paletteId: 'signature-ivory',
    stems: {
      'garden-rose': 3,
      delphinium: 4,
      hydrangea: 2,
      eucalyptus: 4,
    },
  },
  peony: {
    formatId: 'hand-tied',
    paletteId: 'blush-garden',
    stems: {
      'dutch-peony': 5,
      'garden-rose': 4,
      chamomile: 3,
      eucalyptus: 3,
    },
  },
};

// Nama piece & grup bawaan dari Studio CRM diterjemahkan untuk tampilan tamu Indonesia.
// ID baru yang ditambahkan studio tetap memakai nama aslinya.
const WEDDING_PIECE_LABELS_ID: Record<string, string> = {
  'piece-bridal-bouquet': 'Buket Pengantin',
  'piece-bridesmaid': 'Buket Bridesmaid',
  'piece-boutonniere': 'Bunga Jas (Boutonniere)',
  'piece-corsage': 'Korsase Pengantin Pria',
  'piece-ceremony-arch': 'Dekorasi Altar / Arch',
  'piece-aisle-meadow': 'Bunga Lorong (Aisle)',
  'piece-centerpiece': 'Bunga Meja (Centerpiece)',
  'piece-bud-vase-trio': 'Bud Vase Meja (3)',
};

const WEDDING_GROUP_LABELS_ID: Record<string, string> = {
  'PERSONAL FLOWERS': 'BUNGA PRIBADI',
  CEREMONY: 'UPACARA / ALTAR',
  RECEPTION: 'RESEPSI / MEJA',
};

function getTomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

function formatPublishedMoney(
  amountSGD: number,
  cfg: CalculatorConfig,
  storefrontCurrency: CurrencyCode,
  useStorefrontCurrency: boolean
): string {
  if (useStorefrontCurrency) {
    return formatPrice(amountSGD, storefrontCurrency);
  }
  const sym = cfg.customSymbol.trim() || 'S$';
  const rounded = Math.round(amountSGD);
  const numStr =
    cfg.thousandsSeparator === 'period'
      ? rounded.toLocaleString('de-DE')
      : cfg.thousandsSeparator === 'space'
        ? rounded.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')
        : rounded.toLocaleString('en-US');
  return cfg.symbolPosition === 'before' ? `${sym}${numStr}` : `${numStr} ${sym}`;
}

function formatPieceUnit(
  piece: CalculatorPiece,
  cfg: CalculatorConfig,
  language: Language
): string {
  if (cfg.neverShowEach && (!piece.pricingUnit || piece.pricingUnit === 'each')) {
    return '';
  }
  const id = language === 'id';
  switch (piece.pricingUnit) {
    case 'counted':
      return id ? ' / unit' : ' counted';
    case 'per-guest':
      return id ? ' / tamu' : ' / guest';
    case 'per-foot':
      return ' / ft';
    case 'each':
    default:
      return cfg.neverShowEach ? '' : id ? ' / pcs' : ' each';
  }
}

export function PriceSimulator({
  language,
  currency,
  publishedCalculator,
  onSendEstimateToCrm,
  onOpenCrm,
}: PriceSimulatorProps) {
  const t = copy[language].simulator;
  // Legacy no-op: stem-builder UI removed (wedding-only), keep dead handler references type-safe.
  const onAddToCart = (_item: CartItem) => {};
  const theme = publishedCalculator.brandTheme;

  const localizedPieceName = (piece: CalculatorPiece) =>
    language === 'id' ? WEDDING_PIECE_LABELS_ID[piece.id] || piece.name : piece.name;
  const localizedGroupName = (label: string) =>
    language === 'id' ? WEDDING_GROUP_LABELS_ID[label] || label : label;

  const [builderMode, setBuilderMode] = useState<'stems' | 'event-pieces'>('event-pieces');
  const [syncEstimatorCurrency, setSyncEstimatorCurrency] = useState(true);
  const useStorefrontCurrency =
    syncEstimatorCurrency ||
    !publishedCalculator.customSymbol.trim() ||
    publishedCalculator.customSymbol.trim() === 'S$';

  // Event & Wedding Pieces mode (synced directly with CRM Calculator Publisher)
  // Start empty so every visitor begins from a clean slate; presets are opt-in via buttons.
  const [pieceCounts, setPieceCounts] = useState<Record<string, number>>({});
  const [copiedEstimate, setCopiedEstimate] = useState(false);

  // Custom Stem Builder mode
  const [selectedFormatId, setSelectedFormatId] = useState<string>('bloom-box');
  const [stemCounts, setStemCounts] = useState<Record<string, number>>({});
  const [selectedPaletteId, setSelectedPaletteId] = useState<string>('sunset-reverie');
  const [selectedAddons, setSelectedAddons] = useState<string[]>(['silk-ribbon']);
  const [deliveryDate, setDeliveryDate] = useState<string>(getTomorrow);
  const [cardNote, setCardNote] = useState<string>('');
  const [justAdded, setJustAdded] = useState(false);

  const [showProposalForm, setShowProposalForm] = useState(false);
  const [proposalClientName, setProposalClientName] = useState('');
  const [proposalContact, setProposalContact] = useState('');
  const [proposalEventTitle, setProposalEventTitle] = useState('');
  const [proposalVenue, setProposalVenue] = useState('');
  const [crmSuccessRef, setCrmSuccessRef] = useState<string | null>(null);

  const activeFormat =
    SIMULATOR_FORMATS.find((f) => f.id === selectedFormatId) || SIMULATOR_FORMATS[0];

  const activePalette =
    PALETTE_OPTIONS.find((p) => p.id === selectedPaletteId) || PALETTE_OPTIONS[0];

  const groupedPieces = useMemo(() => {
    const groups: { label: string; items: CalculatorPiece[] }[] = [];
    publishedCalculator.pieces
      .filter((p) => p.enabled)
      .forEach((piece) => {
        let grp = groups.find((g) => g.label === piece.groupLabel);
        if (!grp) {
          grp = { label: piece.groupLabel, items: [] };
          groups.push(grp);
        }
        grp.items.push(piece);
      });
    return groups;
  }, [publishedCalculator.pieces]);

  const piecesEstimate = useMemo(() => {
    let subtotalMin = 0;
    let subtotalMax = 0;
    let feeMin = 0;
    let feeMax = 0;
    let totalQty = 0;
    const feeRate = Math.max(0, publishedCalculator.feePercent || 0) / 100;

    const rows = publishedCalculator.pieces
      .filter((p) => p.enabled && (pieceCounts[p.id] || 0) > 0)
      .map((p) => {
        const qty = pieceCounts[p.id] || 0;
        totalQty += qty;
        const rowMin = qty * p.minPrice;
        const rowMax = qty * p.maxPrice;
        subtotalMin += rowMin;
        subtotalMax += rowMax;
        if (!p.noFee && feeRate > 0) {
          feeMin += rowMin * feeRate;
          feeMax += rowMax * feeRate;
        }
        return { ...p, qty, rowMin, rowMax };
      });

    const min = Math.round(subtotalMin + feeMin);
    const max = Math.round(subtotalMax + feeMax);
    const hasRentals = rows.some((r) => publishedCalculator.rentalSections.includes(r.groupLabel));
    const belowMinimum =
      publishedCalculator.minimumProjectSGD > 0 && max < publishedCalculator.minimumProjectSGD;

    return {
      rows,
      subtotalMin: Math.round(subtotalMin),
      subtotalMax: Math.round(subtotalMax),
      feeMin: Math.round(feeMin),
      feeMax: Math.round(feeMax),
      min,
      max,
      totalQty,
      hasRentals,
      belowMinimum,
    };
  }, [publishedCalculator, pieceCounts]);

  const updateStem = (stemId: string, delta: number) => {
    setStemCounts((prev) => {
      const nextCount = Math.max(0, Math.min(40, (prev[stemId] || 0) + delta));
      const updated = { ...prev };
      if (nextCount === 0) {
        delete updated[stemId];
      } else {
        updated[stemId] = nextCount;
      }
      return updated;
    });
  };

  const applyPreset = (key: keyof typeof PRESETS) => {
    const preset = PRESETS[key];
    setSelectedFormatId(preset.formatId);
    setSelectedPaletteId(preset.paletteId);
    setStemCounts({ ...preset.stems });
  };

  const toggleAddon = (addonId: string) => {
    setSelectedAddons((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  const breakdown = useMemo(() => {
    const stemRows = SIMULATOR_STEMS.filter((stem) => (stemCounts[stem.id] || 0) > 0).map(
      (stem) => {
        const count = stemCounts[stem.id] || 0;
        return {
          ...stem,
          count,
          lineTotalSGD: count * stem.pricePerStemSGD,
        };
      }
    );

    const totalStems = stemRows.reduce((sum, r) => sum + r.count, 0);
    const stemsCostSGD = stemRows.reduce((sum, r) => sum + r.lineTotalSGD, 0);

    const addonRows = SIMULATOR_ADDONS.filter((a) => selectedAddons.includes(a.id));
    const addonsCostSGD = addonRows.reduce((sum, a) => sum + a.priceSGD, 0);

    const totalSGD = activeFormat.baseFeeSGD + stemsCostSGD + addonsCostSGD;

    let sizeId: 'petite' | 'classic' | 'grand' = 'classic';
    let scaleLabel = language === 'en' ? 'Classic Proportion' : 'Proporsi Klasik';
    if (totalStems <= 10) {
      sizeId = 'petite';
      scaleLabel = language === 'en' ? 'Petite Proportion' : 'Proporsi Petite';
    } else if (totalStems >= 20) {
      sizeId = 'grand';
      scaleLabel = language === 'en' ? 'Grand Atelier Scale' : 'Skala Grand Atelier';
    }

    return {
      stemRows,
      totalStems,
      stemsCostSGD,
      addonRows,
      addonsCostSGD,
      totalSGD,
      sizeId,
      scaleLabel,
    };
  }, [stemCounts, selectedAddons, activeFormat, language]);

  const canOrderStems = breakdown.totalStems >= 3;
  const canSubmitEventPieces =
    piecesEstimate.totalQty >= 1 &&
    !(publishedCalculator.blockBelowMinimum && piecesEstimate.belowMinimum);

  const buildEventEstimateText = () => {
    const fmt = (val: number) =>
      formatPublishedMoney(val, publishedCalculator, currency, useStorefrontCurrency);
    const lines = [
      `${siteConfig.brandName} ΓÇö Floral Event Estimate (${useStorefrontCurrency ? currency : publishedCalculator.customSymbol || 'SGD'})`,
      `${publishedCalculator.title} ${publishedCalculator.titleItalic}`,
      '',
      ...piecesEstimate.rows.map(
        (r) =>
          `- ${r.qty}x ${localizedPieceName(r)}: ${
            r.rowMin === r.rowMax ? fmt(r.rowMin) : `${fmt(r.rowMin)} ΓÇô ${fmt(r.rowMax)}`
          }`
      ),
      '',
      `${publishedCalculator.subtotalLabel}: ${
        piecesEstimate.subtotalMin === piecesEstimate.subtotalMax
          ? fmt(piecesEstimate.subtotalMin)
          : `${fmt(piecesEstimate.subtotalMin)} ΓÇô ${fmt(piecesEstimate.subtotalMax)}`
      }`,
      ...(!publishedCalculator.hideFeeLine && piecesEstimate.feeMax > 0
        ? [
            `${publishedCalculator.feeLabel} (${publishedCalculator.feePercent}%): ${
              piecesEstimate.feeMin === piecesEstimate.feeMax
                ? fmt(piecesEstimate.feeMin)
                : `${fmt(piecesEstimate.feeMin)} ΓÇô ${fmt(piecesEstimate.feeMax)}`
            }`,
          ]
        : []),
      `${publishedCalculator.totalLabel}: ${
        piecesEstimate.min === piecesEstimate.max
          ? fmt(piecesEstimate.min)
          : `${fmt(piecesEstimate.min)} ΓÇô ${fmt(piecesEstimate.max)}`
      }`,
    ];
    return lines.join('\n');
  };

  const handleCopyEventEstimate = async () => {
    try {
      await navigator.clipboard.writeText(buildEventEstimateText());
      setCopiedEstimate(true);
      setTimeout(() => setCopiedEstimate(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadEventSummary = () => {
    const text = buildEventEstimateText();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'floral-estimate-summary.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleAddSimulatedToBag = () => {
    if (!canOrderStems) return;
    const formatName = language === 'en' ? activeFormat.nameEn : activeFormat.nameId;
    const paletteName = language === 'en' ? activePalette.labelEn : activePalette.labelId;
    const stemSummary = breakdown.stemRows
      .map((s) => `${s.count}x ${language === 'en' ? s.nameEn : s.nameId}`)
      .join(', ');
    const addonSummary = breakdown.addonRows
      .map((a) => (language === 'en' ? a.nameEn : a.nameId))
      .join(', ');

    const combinedNote = [
      cardNote.trim(),
      `Stems: ${stemSummary}`,
      addonSummary ? `Add-ons: ${addonSummary}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const item: CartItem = {
      cartItemId: `sim-${activeFormat.id}-${Date.now()}`,
      productId: `custom-${activeFormat.id}`,
      name: `Custom ${formatName}`,
      categoryLabel: language === 'en' ? 'Price Simulator Custom' : 'Rangkaian Custom Simulasi',
      image: activeFormat.image,
      sizeId: breakdown.sizeId,
      sizeLabel: `${breakdown.totalStems} ${language === 'en' ? 'stems' : 'tangkai'}`,
      palette: paletteName,
      deliveryDate,
      cardMessage: combinedNote,
      unitPriceSGD: breakdown.totalSGD,
      quantity: 1,
    };

    onAddToCart(item);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 2000);
  };

  const handleSubmitEstimateToCrm = (e: FormEvent) => {
    e.preventDefault();
    const referenceCode = `FL-${Math.floor(2405 + Math.random() * 7000)}`;
    const isEmail = proposalContact.includes('@');

    if (builderMode === 'event-pieces') {
      if (!canSubmitEventPieces) return;
      const midpoint = Math.round((piecesEstimate.min + piecesEstimate.max) / 2);
      const newLead: CrmLead = {
        id: `lead-${Date.now()}`,
        referenceCode,
        source: 'simulator',
        stage: 'estimate',
        clientName: proposalClientName.trim(),
        clientEmail: isEmail ? proposalContact.trim() : 'concierge@client.local',
        clientPhone: isEmail ? '-' : proposalContact.trim(),
        eventTitle: proposalEventTitle.trim() || 'Wedding / Event Floral Estimate',
        eventDate: deliveryDate,
        venue: proposalVenue.trim() || 'TBD',
        palette: language === 'en' ? activePalette.labelEn : activePalette.labelId,
        estimatedTotalSGD: midpoint,
        depositPaidSGD: 0,
        stemCounts: {
          'garden-rose': piecesEstimate.totalQty * 6,
          ranunculus: piecesEstimate.totalQty * 4,
          eucalyptus: piecesEstimate.totalQty * 5,
        },
        lineItems: [
          ...piecesEstimate.rows.map((r) => ({
            id: `li-ep-${r.id}-${Date.now()}`,
            title: localizedPieceName(r),
            description: `${localizedGroupName(r.groupLabel)} (${formatPublishedMoney(r.minPrice, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(r.maxPrice, publishedCalculator, currency, useStorefrontCurrency)})`,
            quantity: r.qty,
            unitPriceSGD: Math.round((r.minPrice + r.maxPrice) / 2),
          })),
          ...(piecesEstimate.feeMax > 0
            ? [
                {
                  id: `li-fee-${Date.now()}`,
                  title: publishedCalculator.feeLabel,
                  description: `${publishedCalculator.feePercent}% design, delivery & setup`,
                  quantity: 1,
                  unitPriceSGD: Math.round((piecesEstimate.feeMin + piecesEstimate.feeMax) / 2),
                },
              ]
            : []),
        ],
        studioNotes: `Submitted from Published Event Estimator (${formatPublishedMoney(piecesEstimate.min, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(piecesEstimate.max, publishedCalculator, currency, useStorefrontCurrency)}).`,
        createdAt: new Date().toISOString(),
      };
      onSendEstimateToCrm(newLead);
    } else {
      if (!canOrderStems) return;
      const formatName = language === 'en' ? activeFormat.nameEn : activeFormat.nameId;
      const paletteName = language === 'en' ? activePalette.labelEn : activePalette.labelId;
      const stemSummary = breakdown.stemRows
        .map((s) => `${s.count}x ${language === 'en' ? s.nameEn : s.nameId}`)
        .join(', ');

      const newLead: CrmLead = {
        id: `lead-${Date.now()}`,
        referenceCode,
        source: 'simulator',
        stage: 'estimate',
        clientName: proposalClientName.trim(),
        clientEmail: isEmail ? proposalContact.trim() : 'concierge@client.local',
        clientPhone: isEmail ? '-' : proposalContact.trim(),
        eventTitle: proposalEventTitle.trim() || `Custom ${formatName}`,
        eventDate: deliveryDate,
        venue: proposalVenue.trim() || 'Private Delivery',
        palette: paletteName,
        estimatedTotalSGD: breakdown.totalSGD,
        depositPaidSGD: 0,
        stemCounts: { ...stemCounts },
        lineItems: [
          {
            id: `li-fmt-${Date.now()}`,
            title: `${formatName} (${breakdown.totalStems} stems)`,
            description: stemSummary,
            quantity: 1,
            unitPriceSGD: activeFormat.baseFeeSGD + breakdown.stemsCostSGD,
          },
          ...breakdown.addonRows.map((addon) => ({
            id: `li-add-${addon.id}`,
            title: language === 'en' ? addon.nameEn : addon.nameId,
            description: 'Simulator styling upgrade',
            quantity: 1,
            unitPriceSGD: addon.priceSGD,
          })),
        ],
        studioNotes: cardNote.trim()
          ? `Client note: ${cardNote.trim()}`
          : 'Generated via website Price Simulator.',
        createdAt: new Date().toISOString(),
      };
      onSendEstimateToCrm(newLead);
    }

    setCrmSuccessRef(referenceCode);
    setShowProposalForm(false);
    setProposalClientName('');
    setProposalContact('');
    setProposalEventTitle('');
    setProposalVenue('');
  };

  const whatsappHref = useMemo(() => {
    const formatName = language === 'en' ? activeFormat.nameEn : activeFormat.nameId;
    const paletteName = language === 'en' ? activePalette.labelEn : activePalette.labelId;
    const lines = [
      `Hello ${siteConfig.brandName}, I simulated a custom arrangement:`,
      `Format: ${formatName} (${formatPrice(activeFormat.baseFeeSGD, currency)})`,
      `Palette: ${paletteName}`,
      `Delivery Date: ${deliveryDate}`,
      'Selected Blooms:',
      ...breakdown.stemRows.map(
        (s) =>
          `- ${s.count}x ${language === 'en' ? s.nameEn : s.nameId} (${formatPrice(s.lineTotalSGD, currency)})`
      ),
      `Estimated Total: ${formatPrice(breakdown.totalSGD, currency)}`,
    ];
    return `https://wa.me/${siteConfig.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [activeFormat, activePalette, breakdown, currency, deliveryDate, language]);

  return (
    <section
      id="simulator"
      className="border-t border-[#E5E1D8] bg-[#F9F8F6] py-16 lg:py-20"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs tracking-wide text-[#5C615D] mb-2">{t.kicker}</p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C211E] mb-3">
              {t.heading}
            </h2>
            <p className="text-sm text-[#4D544F] leading-relaxed">{t.subheading}</p>
          </div>
        </div>

        {/* Wedding floral estimator */}
        <div
            className="max-w-3xl mx-auto border rounded-xl p-6 sm:p-10 space-y-8"
            style={{
              backgroundColor: theme.cardBg,
              borderColor: theme.accentLineColor,
              color: theme.textColor,
              fontFamily: theme.bodyFont,
            }}
          >
            <div className="text-center space-y-2">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span
                  className="text-[11px] tracking-[0.16em] uppercase"
                  style={{ color: theme.smallPrintColor }}
                >
                  {publishedCalculator.smallLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setSyncEstimatorCurrency((prev) => !prev)}
                  className="px-2 py-0.5 text-[10px] border border-[#DCD7CE] rounded-sm bg-[#FAF9F7] text-[#5C615D] hover:text-[#1C211E] cursor-pointer"
                >
                  {useStorefrontCurrency
                    ? language === 'id'
                      ? `Mata Uang: ${currency}`
                      : `Currency: ${currency}`
                    : language === 'id'
                      ? `Kurs Studio (${publishedCalculator.customSymbol || 'S$'})`
                      : `Studio Rate (${publishedCalculator.customSymbol || 'S$'})`}
                </button>
              </div>
              <h3
                className="text-4xl font-normal"
                style={{ fontFamily: theme.headingFont, color: theme.textColor }}
              >
                {publishedCalculator.title}{' '}
                <span className="italic" style={{ color: theme.estimateAccentColor }}>
                  {publishedCalculator.titleItalic}
                </span>
              </h3>
              <p
                className="text-sm max-w-lg mx-auto leading-relaxed"
                style={{ color: theme.smallPrintColor }}
              >
                {publishedCalculator.introSentence}
              </p>
              <p
                className="text-xs max-w-xl mx-auto leading-relaxed"
                style={{ color: theme.estimateAccentColor }}
              >
                {t.weddingHint}
              </p>
            </div>

            {groupedPieces.map((grp) => {
              const sectionNote = publishedCalculator.sectionNotes?.[grp.label];
              const isRentalGroup = publishedCalculator.rentalSections?.includes(grp.label);
              const groupLabel = localizedGroupName(grp.label);
              return (
                <div key={grp.label} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="text-[11px] tracking-[0.14em] uppercase"
                      style={{ color: theme.smallPrintColor }}
                    >
                      {groupLabel}
                    </div>
                    {isRentalGroup && (
                      <span
                        className="text-[10px] tracking-wide uppercase"
                        style={{ color: theme.estimateAccentColor }}
                      >
                        {language === 'en' ? 'Includes Rentals' : 'Termasuk Sewa Properti'}
                      </span>
                    )}
                  </div>
                  {sectionNote && (
                    <p className="text-xs pb-1" style={{ color: theme.smallPrintColor }}>
                      {sectionNote}
                    </p>
                  )}

                  <div
                    className="divide-y border-t border-b"
                    style={{ borderColor: theme.accentLineColor }}
                  >
                    {grp.items.map((piece) => {
                      const qty = pieceCounts[piece.id] || 0;
                      const unitSuffix = formatPieceUnit(
                        piece,
                        publishedCalculator,
                        language
                      );
                      const pieceName = localizedPieceName(piece);
                      const priceText =
                        piece.minPrice === piece.maxPrice
                          ? `${formatPublishedMoney(piece.minPrice, publishedCalculator, currency, useStorefrontCurrency)}${unitSuffix}`
                          : `${formatPublishedMoney(piece.minPrice, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(piece.maxPrice, publishedCalculator, currency, useStorefrontCurrency)}${unitSuffix}`;
                      return (
                        <div
                          key={piece.id}
                          className="py-4 flex items-center justify-between gap-4"
                          style={{ borderColor: theme.accentLineColor }}
                        >
                          <div>
                            <div
                              className="text-xl"
                              style={{ fontFamily: theme.headingFont, color: theme.textColor }}
                            >
                              {pieceName}
                            </div>
                            <div
                              className="text-xs tabular-nums"
                              style={{ color: theme.smallPrintColor }}
                            >
                              {priceText}
                            </div>
                          </div>

                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setPieceCounts((prev) => ({
                                  ...prev,
                                  [piece.id]: Math.max(0, (prev[piece.id] || 0) - 1),
                                }))
                              }
                              className="w-8 h-8 rounded-full border border-[#DCD7CE] bg-[#FAF9F7] inline-flex items-center justify-center hover:bg-[#EFECE6] cursor-pointer text-[#1C211E]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center text-sm font-medium tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setPieceCounts((prev) => ({
                                  ...prev,
                                  [piece.id]: Math.min(
                                    publishedCalculator.maxQtyPerItem || 50,
                                    (prev[piece.id] || 0) + 1
                                  ),
                                }))
                              }
                              className="w-8 h-8 rounded-full border border-[#DCD7CE] bg-[#FAF9F7] inline-flex items-center justify-center hover:bg-[#EFECE6] cursor-pointer text-[#1C211E]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Subtotal, Fee & Estimated Total */}
            <div
              className="p-6 border rounded-xl space-y-4"
              style={{
                backgroundColor: theme.pageBg,
                borderColor: theme.accentLineColor,
              }}
            >
              {piecesEstimate.totalQty > 0 && (
                <div
                  className="space-y-1.5 text-xs pb-3 border-b"
                  style={{ borderColor: theme.accentLineColor, color: theme.smallPrintColor }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span>{publishedCalculator.subtotalLabel}</span>
                    <span className="tabular-nums font-medium">
                      {piecesEstimate.subtotalMin === piecesEstimate.subtotalMax
                        ? formatPublishedMoney(
                            piecesEstimate.subtotalMin,
                            publishedCalculator,
                            currency,
                            useStorefrontCurrency
                          )
                        : `${formatPublishedMoney(piecesEstimate.subtotalMin, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(piecesEstimate.subtotalMax, publishedCalculator, currency, useStorefrontCurrency)}`}
                    </span>
                  </div>
                  {!publishedCalculator.hideFeeLine && piecesEstimate.feeMax > 0 && (
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        {publishedCalculator.feeLabel} ({publishedCalculator.feePercent}%)
                      </span>
                      <span className="tabular-nums font-medium">
                        {piecesEstimate.feeMin === piecesEstimate.feeMax
                          ? formatPublishedMoney(
                              piecesEstimate.feeMin,
                              publishedCalculator,
                              currency,
                              useStorefrontCurrency
                            )
                          : `${formatPublishedMoney(piecesEstimate.feeMin, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(piecesEstimate.feeMax, publishedCalculator, currency, useStorefrontCurrency)}`}
                      </span>
                    </div>
                  )}
                  {piecesEstimate.hasRentals && (
                    <div className="text-[11px]">{publishedCalculator.rentalsLabel}</div>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div
                    className="text-[11px] tracking-wider uppercase"
                    style={{ color: theme.smallPrintColor }}
                  >
                    {publishedCalculator.totalLabel}
                  </div>
                  <div
                    className="text-3xl tabular-nums"
                    style={{
                      fontFamily: theme.headingFont,
                      color: theme.estimateAccentColor,
                    }}
                  >
                    {piecesEstimate.min === piecesEstimate.max
                      ? formatPublishedMoney(
                          piecesEstimate.min,
                          publishedCalculator,
                          currency,
                          useStorefrontCurrency
                        )
                      : `${formatPublishedMoney(piecesEstimate.min, publishedCalculator, currency, useStorefrontCurrency)} ΓÇô ${formatPublishedMoney(piecesEstimate.max, publishedCalculator, currency, useStorefrontCurrency)}`}
                  </div>
                  {publishedCalculator.noteUnderTotal && (
                    <p className="text-[11px] mt-1" style={{ color: theme.smallPrintColor }}>
                      {publishedCalculator.noteUnderTotal}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={piecesEstimate.totalQty === 0}
                    onClick={handleDownloadEventSummary}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-white border border-[#DCD7CE] text-[#1C211E] hover:bg-[#F2F0EC] disabled:opacity-45 rounded-sm cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{publishedCalculator.downloadBtnLabel || 'Download'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={piecesEstimate.totalQty === 0}
                    onClick={handleCopyEventEstimate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-white border border-[#DCD7CE] text-[#1C211E] hover:bg-[#F2F0EC] disabled:opacity-45 rounded-sm cursor-pointer"
                  >
                    {copiedEstimate ? (
                      <Check className="w-3.5 h-3.5 text-[#2D3B32]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedEstimate
                        ? language === 'en'
                          ? 'Copied'
                          : 'Tersalin'
                        : publishedCalculator.copyBtnLabel || 'Copy'}
                    </span>
                  </button>
                </div>
              </div>

              {piecesEstimate.belowMinimum && piecesEstimate.totalQty > 0 && (
                <div className="p-3 bg-[#FBF1F0] border border-[#EBD2CE] rounded-sm flex items-start gap-2 text-xs text-[#8C433B]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {publishedCalculator.minimumWarning.replace(
                      '{minimum}',
                      formatPublishedMoney(
                        publishedCalculator.minimumProjectSGD,
                        publishedCalculator,
                        currency,
                        useStorefrontCurrency
                      )
                    )}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={!canSubmitEventPieces}
                  onClick={() => {
                    setCrmSuccessRef(null);
                    setShowProposalForm(true);
                  }}
                  style={{
                    backgroundColor: theme.buttonBg,
                    color: theme.buttonText,
                  }}
                  className="px-6 py-3 text-xs font-medium hover:opacity-90 disabled:opacity-45 rounded-sm cursor-pointer transition-opacity"
                >
                  {publishedCalculator.submitBtnText || t.requestProposalBtn}
                </button>

                {publishedCalculator.inquiryBtnText && (
                  <a
                    href={publishedCalculator.inquiryBtnUrl || '#services'}
                    className="text-xs font-medium underline underline-offset-4 hover:opacity-80"
                    style={{ color: theme.textColor }}
                  >
                    {publishedCalculator.inquiryBtnText}
                  </a>
                )}
              </div>
            </div>

            {crmSuccessRef && (
              <div className="p-4 bg-[#F2F7F4] border border-[#C7DBD0] rounded-sm space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#2D3B32]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {publishedCalculator.thankYouHeading || t.crmSentTitle} ({crmSuccessRef})
                  </span>
                </div>
                <p className="text-xs text-[#4D544F]">
                  {publishedCalculator.thankYouMessage || t.crmSentDesc}
                </p>
                <button
                  type="button"
                  onClick={onOpenCrm}
                  className="text-xs font-medium text-[#2D3B32] underline underline-offset-4 cursor-pointer"
                >
                  {t.openInCrmBtn}
                </button>
              </div>
            )}

            {showProposalForm && (
              <form
                onSubmit={handleSubmitEstimateToCrm}
                className="p-5 bg-[#FAF9F7] border border-[#DCD7CE] rounded-sm space-y-3"
              >
                <h4 className="text-sm font-medium text-[#1C211E]">
                  {publishedCalculator.leadFormHeading || t.proposalFormTitle}
                </h4>
                {publishedCalculator.leadFormSubheading && (
                  <p className="text-xs text-[#5C615D]">
                    {publishedCalculator.leadFormSubheading}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder={t.clientNameLabel}
                    value={proposalClientName}
                    onChange={(e) => setProposalClientName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD7CE] rounded-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder={t.clientContactLabel}
                    value={proposalContact}
                    onChange={(e) => setProposalContact(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD7CE] rounded-sm"
                  />
                  <input
                    type="text"
                    placeholder={t.eventTitleLabel}
                    value={proposalEventTitle}
                    onChange={(e) => setProposalEventTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD7CE] rounded-sm"
                  />
                  <input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD7CE] rounded-sm"
                  />
                </div>
                {publishedCalculator.privacySentence && (
                  <p className="text-[11px] text-[#5C615D]">
                    {publishedCalculator.privacySentence}{' '}
                    <a
                      href={publishedCalculator.privacyUrl || '#atelier'}
                      className="underline underline-offset-2"
                    >
                      {publishedCalculator.privacyLinkText || 'Privacy Policy'}
                    </a>
                    .
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-xs font-medium text-white bg-[#A35047] hover:bg-[#8E433B] rounded-sm cursor-pointer"
                  >
                    {t.sendToCrmBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowProposalForm(false)}
                    className="px-4 py-2.5 text-xs font-medium text-[#5C615D] bg-white border border-[#DCD7CE] rounded-sm cursor-pointer"
                  >
                    {t.cancelBtn}
                  </button>
                </div>
              </form>
            )}
          </div>
      </div>
    </section>
  );
}