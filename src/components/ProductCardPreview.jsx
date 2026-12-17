import React, { useEffect, useState } from 'react';
import { CARD_THEMES, toLogicalPixels } from '../constants';
import { BoxLabelInner, MinimalTagInner } from './BoxLabelPreview';

export function formatMrp(mrp, currency) {
  if (!mrp && mrp !== 0) return '';
  const cleaned = String(mrp).replace(/,/g, '').trim();
  const num = Number(cleaned);
  if (!Number.isNaN(num) && cleaned !== '') {
    const formatted = currency === '₹'
      ? num.toLocaleString('en-IN')
      : num.toLocaleString('en-US');
    return `${currency} ${formatted}`;
  }
  return `${currency} ${mrp}`;
}

export default function ProductCardPreview({
  product,
  design,
  maxPreviewWidth = 660,
  maxPreviewHeight = 660,
  printMode = false,
  onToggleSizeMark,
  interactive = false,
  selectedPart = null,
  onSelectPart,
  onChangeBoxLayout,
  onChangeCustomElements,
}) {
  const [viewportW, setViewportW] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    if (printMode || typeof window === 'undefined') return undefined;
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [printMode]);

  const theme = CARD_THEMES[design.theme] || CARD_THEMES.light;
  const logicalW = toLogicalPixels(design.width, design.unit);
  const logicalH = toLogicalPixels(design.height, design.unit);

  const effectiveMaxW =
    viewportW <= 768
      ? Math.max(120, Math.min(maxPreviewWidth, viewportW - 64))
      : maxPreviewWidth;
  const effectiveMaxH =
    viewportW <= 768
      ? Math.max(90, Math.min(maxPreviewHeight, 440))
      : maxPreviewHeight;

  const maxScaleCap = design.templateId === 'box-label' ? 1.0 : 1.35;
  const previewScale = printMode
    ? 1
    : Math.min(effectiveMaxW / logicalW, effectiveMaxH / logicalH, maxScaleCap);

  const minSide = Math.min(logicalW, logicalH);
  const fScale = (minSide / 420) * (design.fontScale / 100);
  const pad = Math.round((design.padding / 100) * minSide * 0.25);
  const radius = Math.round((design.borderRadius / 100) * minSide * 0.14);

  const isMinimal = design.theme === 'minimal';
  const accent = design.accentColor || '#2563EB';
  const sizes = product.sizes || [];

  const renderPhoto = (extraStyle = {}) => (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: theme.photoBg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...extraStyle,
      }}
    >
      {product.photo ? (
        <img
          src={product.photo}
          alt={product.article || 'Product'}
          style={{
            width: '100%',
            height: '100%',
            objectFit: product.photoFit || 'contain',
            transform: `scale(${product.photoZoom || 1}) rotate(${product.photoRotate || 0}deg)`,
            transition: 'transform 0.15s ease',
            display: 'block',
          }}
        />
      ) : (
        <span
          style={{
            color: theme.muted,
            fontSize: `${Math.max(11, 14 * fScale)}px`,
            fontWeight: 600,
          }}
        >
          No Photo
        </span>
      )}

      {design.showBrandBadge && design.brandName?.trim() && (
        <div
          style={{
            position: 'absolute',
            top: `${Math.max(8, pad * 0.65)}px`,
            left: `${Math.max(8, pad * 0.65)}px`,
            background: accent,
            color: '#fff',
            padding: `${Math.max(3, 5 * fScale)}px ${Math.max(8, 11 * fScale)}px`,
            borderRadius: '999px',
            fontSize: `${Math.max(9, 11 * fScale)}px`,
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
          }}
        >
          {design.brandName.trim()}
        </div>
      )}
    </div>
  );

  const renderSizes = (compact = false) => {
    if (!design.showSizeLabel || sizes.length === 0) return null;
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: `${Math.max(4, 6 * fScale)}px`,
        }}
      >
        <span
          style={{
            fontSize: `${Math.max(8, 10 * fScale)}px`,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
            color: theme.muted,
          }}
        >
          Available Sizes
        </span>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: `${Math.max(4, (compact ? 4 : 6) * fScale)}px`,
          }}
        >
          {sizes.map((sz, idx) => (
            <span
              key={`${sz}-${idx}`}
              style={{
                padding: `${Math.max(2, (compact ? 3 : 4) * fScale)}px ${Math.max(6, (compact ? 7 : 10) * fScale)}px`,
                borderRadius: `${Math.max(4, 6 * fScale)}px`,
                background: theme.pillBg,
                color: theme.pillText,
                border: `1px solid ${isMinimal ? theme.border : theme.border}`,
                fontSize: `${Math.max(9, (compact ? 11 : 12.5) * fScale)}px`,
                fontWeight: 700,
                lineHeight: 1.2,
              }}
            >
              {sz}
            </span>
          ))}
        </div>
      </div>
    );
  };

  const renderInfoBlock = (isSticker = false, isOverlay = false) => {
    const textColor = isOverlay ? '#FFFFFF' : theme.text;
    const mutedColor = isOverlay ? 'rgba(255,255,255,0.78)' : theme.muted;

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: `${Math.max(6, (isSticker ? 6 : 10) * fScale)}px`,
          padding: `${pad}px`,
          backgroundColor: isOverlay ? 'transparent' : theme.infoBg,
          height: '100%',
          minWidth: 0,
        }}
      >
        {/* Top Row: Article + MRP */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: `${Math.max(8, 12 * fScale)}px`,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: `${Math.max(8, 10 * fScale)}px`,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: isOverlay ? 'rgba(255,255,255,0.75)' : accent,
                marginBottom: `${Math.max(2, 3 * fScale)}px`,
              }}
            >
              Article
            </div>
            <div
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontSize: `${Math.max(13, (isSticker ? 18 : 22) * fScale)}px`,
                fontWeight: 800,
                color: textColor,
                lineHeight: 1.15,
                wordBreak: 'break-word',
              }}
            >
              {product.article?.trim() || ''}
            </div>
            {product.subtitle?.trim() && (
              <div
                style={{
                  fontSize: `${Math.max(10, 12.5 * fScale)}px`,
                  fontWeight: 500,
                  color: mutedColor,
                  marginTop: `${Math.max(2, 3 * fScale)}px`,
                }}
              >
                {product.subtitle}
              </div>
            )}
          </div>

          <div
            style={{
              textAlign: 'right',
              flexShrink: 0,
              background: isOverlay ? 'rgba(15,23,42,0.72)' : `${accent}14`,
              border: `1px solid ${isOverlay ? 'rgba(255,255,255,0.2)' : `${accent}33`}`,
              borderRadius: `${Math.max(6, 10 * fScale)}px`,
              padding: `${Math.max(4, 6 * fScale)}px ${Math.max(8, 12 * fScale)}px`,
            }}
          >
            <div
              style={{
                fontSize: `${Math.max(8, 9.5 * fScale)}px`,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: isOverlay ? 'rgba(255,255,255,0.75)' : mutedColor,
              }}
            >
              MRP
            </div>
            <div
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontSize: `${Math.max(13, (isSticker ? 17 : 21) * fScale)}px`,
                fontWeight: 800,
                color: isOverlay ? '#FFFFFF' : accent,
                lineHeight: 1.15,
              }}
            >
              {formatMrp(product.mrp, product.currency || '₹')}
            </div>
            {product.showTaxNote && (
              <div
                style={{
                  fontSize: `${Math.max(7, 8.5 * fScale)}px`,
                  color: mutedColor,
                  marginTop: '1px',
                }}
              >
                Incl. of all taxes
              </div>
            )}
          </div>
        </div>

        {/* Colour Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: `${Math.max(6, 8 * fScale)}px`,
            paddingTop: `${Math.max(4, 6 * fScale)}px`,
            borderTop: `1px solid ${isOverlay ? 'rgba(255,255,255,0.2)' : theme.border}`,
          }}
        >
          <span
            style={{
              width: `${Math.max(10, 14 * fScale)}px`,
              height: `${Math.max(10, 14 * fScale)}px`,
              borderRadius: '999px',
              backgroundColor: product.colourHex || '#111827',
              border: '2px solid #fff',
              boxShadow: '0 0 0 1px rgba(15,23,42,0.28)',
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: `${Math.max(9, 11 * fScale)}px`,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: mutedColor,
            }}
          >
            Colour:
          </span>
          <span
            style={{
              fontSize: `${Math.max(11, 13 * fScale)}px`,
              fontWeight: 700,
              color: textColor,
            }}
          >
            {product.colourName?.trim() || ''}
          </span>
        </div>

        {/* Sizes */}
        {renderSizes(isSticker)}
      </div>
    );
  };

  const photoPct = Math.min(80, Math.max(28, design.photoRatio || 58));
  const infoPct = 100 - photoPct;

  let cardContent = null;

  if (design.templateId === 'box-label') {
    cardContent = (
      <BoxLabelInner
        product={product}
        design={design}
        logicalW={logicalW}
        logicalH={logicalH}
        onToggleSizeMark={onToggleSizeMark}
        interactive={interactive}
        selectedPart={selectedPart}
        onSelectPart={onSelectPart}
        onChangeBoxLayout={onChangeBoxLayout}
        onChangeCustomElements={onChangeCustomElements}
      />
    );
  } else if (design.templateId === 'minimal-tag') {
    cardContent = (
      <MinimalTagInner
        product={product}
        design={design}
        logicalW={logicalW}
        logicalH={logicalH}
      />
    );
  } else if (design.layout === 'horizontal') {
    cardContent = (
      <div style={{ display: 'flex', flexDirection: 'row', width: '100%', height: '100%' }}>
        {renderPhoto({ width: `${photoPct}%`, height: '100%', flexShrink: 0 })}
        <div style={{ width: `${infoPct}%`, height: '100%', minWidth: 0 }}>
          {renderInfoBlock(false, false)}
        </div>
      </div>
    );
  } else if (design.layout === 'sticker') {
    // Retail box/label tag style with crisp framed split
    cardContent = (
      <div
        style={{
          display: 'flex',
          flexDirection: logicalW >= logicalH ? 'row' : 'column',
          width: '100%',
          height: '100%',
          border: `${Math.max(2, 3 * fScale)}px solid ${theme.text}`,
          borderRadius: `${radius}px`,
          overflow: 'hidden',
        }}
      >
        {renderPhoto(
          logicalW >= logicalH
            ? {
                width: `${photoPct}%`,
                height: '100%',
                borderRight: `2px dashed ${theme.border}`,
              }
            : {
                width: '100%',
                height: `${photoPct}%`,
                borderBottom: `2px dashed ${theme.border}`,
              }
        )}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          {renderInfoBlock(true, false)}
        </div>
      </div>
    );
  } else if (design.layout === 'overlay') {
    cardContent = (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {renderPhoto({ width: '100%', height: '100%' })}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(to top, rgba(15,23,42,0.92) 0%, rgba(15,23,42,0.45) 45%, rgba(15,23,42,0.04) 100%)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
          }}
        >
          <div style={{ width: '100%' }}>{renderInfoBlock(false, true)}</div>
        </div>
      </div>
    );
  } else {
    // Default: Vertical
    cardContent = (
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
        {renderPhoto({ width: '100%', height: `${photoPct}%`, flexShrink: 0 })}
        <div style={{ width: '100%', height: `${infoPct}%`, minHeight: 0 }}>
          {renderInfoBlock(false, false)}
        </div>
      </div>
    );
  }

  const useZeroRadius = design.templateId === 'box-label' || design.templateId === 'minimal-tag';
  const boxRadiusPx = Math.max(0, Number(design.frameRadius) || 0);
  const effectiveRadiusStr =
    design.templateId === 'box-label'
      ? `${boxRadiusPx}px`
      : useZeroRadius
        ? '0px'
        : `${radius}px`;
  const effectiveBgColor =
    design.templateId === 'box-label'
      ? design.cardBgColor || '#FFFFFF'
      : useZeroRadius
        ? '#FFFFFF'
        : theme.cardBg;

  const outerStyle = printMode
    ? {
        width: `${design.width}${design.unit}`,
        height: `${design.height}${design.unit}`,
        backgroundColor: effectiveBgColor,
        borderRadius: effectiveRadiusStr,
        border: useZeroRadius
          ? 'none'
          : isMinimal
            ? `2px solid ${theme.border}`
            : `1px solid ${theme.border}`,
        overflow: 'hidden',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }
    : {
        width: `${logicalW * previewScale}px`,
        height: `${logicalH * previewScale}px`,
        position: 'relative',
        flexShrink: 0,
      };

  const innerStyle = printMode
    ? { width: '100%', height: '100%' }
    : {
        width: `${logicalW}px`,
        height: `${logicalH}px`,
        transform: `scale(${previewScale})`,
        transformOrigin: 'top left',
        backgroundColor: effectiveBgColor,
        borderRadius: effectiveRadiusStr,
        border: useZeroRadius
          ? 'none'
          : isMinimal
            ? `2px solid ${theme.border}`
            : `1px solid ${theme.border}`,
        overflow: interactive && design.templateId === 'box-label' ? 'visible' : 'hidden',
        boxShadow: '0 20px 50px rgba(15, 23, 42, 0.16)',
      };

  return (
    <div style={outerStyle}>
      <div style={innerStyle}>{cardContent}</div>
    </div>
  );
}
