import React, { useEffect, useRef, useState } from 'react';
import { toLogicalPixels } from '../constants';
import {
  BOX_PART_LABELS,
  mergeBoxLayout,
  resolveCustomElementText,
} from '../templates/boxLayoutDefaults';
import { buildDefaultQrPayload, generateQrDataUrl } from '../utils/qrHelper';

export function formatBoxMrp(product) {
  const currency = product.currency || '₹';
  const raw = product.mrp;
  if (raw === '' || raw === undefined || raw === null) {
    return '';
  }
  const cleaned = String(raw).replace(/,/g, '').trim();
  const num = Number(cleaned);
  const valStr =
    !Number.isNaN(num) && cleaned !== ''
      ? currency === '₹'
        ? num.toLocaleString('en-IN')
        : num.toLocaleString('en-US')
      : String(raw);

  return `${currency}${valStr}${product.mrpSlashDash ? '/-' : ''}`;
}

export function isBoxOutsideLabel(box, logicalW, logicalH) {
  return (
    box.x + box.w <= 2 ||
    box.x >= logicalW - 2 ||
    box.y + box.h <= 2 ||
    box.y >= logicalH - 2
  );
}

export function BoxLabelInner({
  product,
  design,
  logicalW,
  logicalH,
  onToggleSizeMark,
  interactive = false,
  selectedPart = null,
  onSelectPart,
  onChangeBoxLayout,
  onChangeCustomElements,
}) {
  const [qrUrl, setQrUrl] = useState('');
  const [draggingKey, setDraggingKey] = useState(null);
  const cardRef = useRef(null);

  const qrPayload = product.qrCustomText?.trim() || buildDefaultQrPayload(product);

  useEffect(() => {
    let active = true;
    if (!product.showQr) {
      setQrUrl('');
      return;
    }
    generateQrDataUrl(qrPayload, 240)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload, product.showQr]);

  const layout = mergeBoxLayout(design.boxLayout);
  const customElements = Array.isArray(design.customElements) ? design.customElements : [];
  const sizes = design.showSizeLabel ? product.sizes || [] : [];
  const marks = product.sizeMarks || {};

  const snap = (val) => (design.snapToGrid ? Math.round(val / 4) * 4 : Math.round(val));

  const getFlexAlign = (align) =>
    align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';

  const startPointerAction = (e, key, actionType, onClickNoDrag) => {
    const isCustomKey = String(key).startsWith('ce:');
    if (!interactive) return;
    if (isCustomKey && !onChangeCustomElements) return;
    if (!isCustomKey && !onChangeBoxLayout) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    if (onSelectPart) onSelectPart(key);

    const cardEl = cardRef.current;
    if (!cardEl) return;
    const cardRect = cardEl.getBoundingClientRect();
    const scaleX = cardRect.width / logicalW || 1;
    const scaleY = cardRect.height / logicalH || 1;
    const viewportEl = cardEl.closest('.canvas-viewport');
    const viewportRect = viewportEl ? viewportEl.getBoundingClientRect() : null;

    const customId = isCustomKey ? String(key).slice(3) : null;
    const targetBox = isCustomKey
      ? customElements.find((c) => c.id === customId)
      : layout[key];
    if (!targetBox) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startBox = { ...targetBox };
    let moved = false;
    setDraggingKey(key);

    const applyUpdate = (patch) => {
      if (isCustomKey) {
        onChangeCustomElements(
          customElements.map((el) => (el.id === customId ? { ...startBox, ...patch } : el))
        );
      } else {
        onChangeBoxLayout({
          ...layout,
          [key]: {
            ...startBox,
            ...patch,
          },
        });
      }
    };

    const onMove = (ev) => {
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      if (Math.hypot(dxPx, dyPx) > 4) moved = true;

      const dxLogical = dxPx / scaleX;
      const dyLogical = dyPx / scaleY;

      if (actionType === 'move') {
        let nextX = startBox.x + dxLogical;
        let nextY = startBox.y + dyLogical;

        if (viewportRect) {
          const padPx = 6;
          const elemScreenW = startBox.w * scaleX;
          const elemScreenH = startBox.h * scaleY;

          const minLeft = viewportRect.left + padPx;
          const maxLeft = Math.max(minLeft, viewportRect.right - padPx - elemScreenW);
          const minTop = viewportRect.top + padPx;
          const maxTop = Math.max(minTop, viewportRect.bottom - padPx - elemScreenH);

          const rawScreenLeft = cardRect.left + nextX * scaleX;
          const rawScreenTop = cardRect.top + nextY * scaleY;

          const clampedLeft = Math.min(maxLeft, Math.max(minLeft, rawScreenLeft));
          const clampedTop = Math.min(maxTop, Math.max(minTop, rawScreenTop));

          nextX = (clampedLeft - cardRect.left) / scaleX;
          nextY = (clampedTop - cardRect.top) / scaleY;
        }

        applyUpdate({
          x: snap(nextX),
          y: snap(nextY),
        });
      } else if (actionType === 'resize') {
        let nextW = Math.max(24, startBox.w + dxLogical);
        let nextH = Math.max(18, startBox.h + dyLogical);

        if (viewportRect) {
          const padPx = 6;
          const elemScreenLeft = cardRect.left + startBox.x * scaleX;
          const elemScreenTop = cardRect.top + startBox.y * scaleY;
          const maxW = (viewportRect.right - padPx - elemScreenLeft) / scaleX;
          const maxH = (viewportRect.bottom - padPx - elemScreenTop) / scaleY;
          nextW = Math.min(Math.max(24, maxW), nextW);
          nextH = Math.min(Math.max(18, maxH), nextH);
        }

        applyUpdate({
          w: snap(nextW),
          h: snap(nextH),
        });
      }
    };

    const onUp = () => {
      setDraggingKey(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved && onClickNoDrag) {
        onClickNoDrag();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderBoxShell = (partKey, box, labelTitle, content, extraStyle = {}) => {
    const isSelected = interactive && selectedPart === partKey;
    const isDragging = interactive && draggingKey === partKey;
    const outside = interactive && isBoxOutsideLabel(box, logicalW, logicalH);
    const hasBg = box.bgColor && box.bgColor !== 'transparent';
    const isMediaPart = partKey === 'photo' || partKey === 'secondaryPhoto';

    return (
      <div
        key={partKey}
        data-part-key={partKey}
        onPointerDown={(e) => startPointerAction(e, partKey, 'move')}
        style={{
          position: 'absolute',
          left: `${box.x}px`,
          top: `${box.y}px`,
          width: `${box.w}px`,
          height: `${box.h}px`,
          boxSizing: 'border-box',
          cursor: interactive ? (isDragging ? 'grabbing' : 'grab') : 'default',
          userSelect: 'none',
          touchAction: 'none',
          zIndex: isDragging ? 30 : isMediaPart ? (isSelected ? 2 : 1) : isSelected ? 20 : 5,
          outline: interactive
            ? isSelected
              ? '1.5px solid #2563EB'
              : outside
                ? '1.5px dashed #D97706'
                : '1px dashed transparent'
            : 'none',
          background: hasBg
            ? box.bgColor
            : outside
              ? 'rgba(255, 255, 255, 0.92)'
              : 'transparent',
          boxShadow: outside ? '0 4px 12px rgba(15, 23, 42, 0.12)' : 'none',
          borderRadius: box.borderRadius
            ? `${box.borderRadius}px`
            : outside
              ? '4px'
              : '0px',
          transition: isDragging ? 'none' : 'outline-color 0.12s ease',
          ...extraStyle,
        }}
        className={interactive ? 'draggable-label-part' : undefined}
      >
        {content}

        {interactive && isSelected && (
          <>
            <div
              style={{
                position: 'absolute',
                top: '-18px',
                left: 0,
                background: outside ? '#D97706' : '#2563EB',
                color: '#FFFFFF',
                fontSize: '9px',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '4px',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                lineHeight: 1.4,
              }}
            >
              {labelTitle}
              {outside ? ' (Off Label)' : ''}
            </div>
            <div
              onPointerDown={(e) => startPointerAction(e, partKey, 'resize')}
              className="label-resize-handle"
              title="Drag to resize"
              style={{
                position: 'absolute',
                right: '-6px',
                bottom: '-6px',
                width: '12px',
                height: '12px',
                background: '#2563EB',
                border: '1.5px solid #FFFFFF',
                borderRadius: '3px',
                cursor: 'nwse-resize',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                zIndex: 40,
                touchAction: 'none',
              }}
            />
          </>
        )}
      </div>
    );
  };

  const renderPartWrapper = (key, content, extraStyle = {}) => {
    const box = layout[key];
    if (!box || box.visible === false) return null;
    return renderBoxShell(key, box, BOX_PART_LABELS[key] || key, content, extraStyle);
  };

  const parts = [];

  // 1. Brand Title
  if (product.brandTitle?.trim() && layout.brandTitle?.visible !== false) {
    const fs = layout.brandTitle.fontSize || 28;
    const align = layout.brandTitle.align || 'left';
    parts.push(
      renderPartWrapper(
        'brandTitle',
        <div
          style={{
            width: '100%',
            height: '100%',
            fontFamily: "'Plus Jakarta Sans', 'Arial Black', sans-serif",
            fontSize: `${fs}px`,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            lineHeight: 1.05,
            color: layout.brandTitle.color || '#0B0F19',
            textTransform: 'uppercase',
            display: 'flex',
            alignItems: 'center',
            justifyContent: getFlexAlign(align),
            textAlign: align,
            overflow: 'hidden',
          }}
        >
          {product.brandTitle}
        </div>
      )
    );
  }

  // 2. Main Product Photo
  if (layout.photo?.visible !== false) parts.push(
    renderPartWrapper(
      'photo',
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {product.photo ? (
          <img
            src={product.photo}
            alt={product.article || 'Product'}
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: product.photoFit || 'contain',
              transform: `scale(${product.photoZoom || 1}) rotate(${product.photoRotate || 0}deg)`,
              display: 'block',
              pointerEvents: 'none',
            }}
          />
        ) : (
          <span style={{ color: '#94A3B8', fontSize: '12px', fontWeight: 600 }}>
            {interactive ? 'No Photo' : ''}
          </span>
        )}
      </div>
    )
  );

  // 3. Optional Secondary Side Photo
  if (product.secondaryPhoto && layout.secondaryPhoto?.visible !== false) {
    parts.push(
      renderPartWrapper(
        'secondaryPhoto',
        <img
          src={product.secondaryPhoto}
          alt="Side view"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      )
    );
  }

  // 4. ART NO
  if (layout.artNo?.visible !== false) {
    const fs = layout.artNo.fontSize || 17;
    const labelW = Math.round(fs * 5.2);
    const colonW = Math.round(fs * 0.75);
    parts.push(
      renderPartWrapper(
        'artNo',
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'grid',
            gridTemplateColumns: `${labelW}px ${colonW}px 1fr`,
            alignItems: 'center',
            fontFamily: "'Plus Jakarta Sans', 'Arial', sans-serif",
            lineHeight: 1.15,
            color: layout.artNo.color || '#0B0F19',
          }}
        >
          <span style={{ fontSize: `${fs}px`, fontWeight: 800 }}>ART NO</span>
          <span style={{ fontSize: `${fs}px`, fontWeight: 800 }}>:</span>
          <span style={{ fontSize: `${fs}px`, fontWeight: 800, wordBreak: 'break-word' }}>
            {product.article?.trim() || ''}
          </span>
        </div>
      )
    );
  }

  // 5. COLOUR
  if (layout.colour?.visible !== false) {
    const fs = layout.colour.fontSize || 17;
    const labelW = Math.round(fs * 5.2);
    const colonW = Math.round(fs * 0.75);
    parts.push(
      renderPartWrapper(
        'colour',
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'grid',
            gridTemplateColumns: `${labelW}px ${colonW}px 1fr`,
            alignItems: 'start',
            fontFamily: "'Plus Jakarta Sans', 'Arial', sans-serif",
            lineHeight: 1.15,
            color: layout.colour.color || '#0B0F19',
          }}
        >
          <span style={{ fontSize: `${fs}px`, fontWeight: 800 }}>COLOUR</span>
          <span style={{ fontSize: `${fs}px`, fontWeight: 800 }}>:</span>
          <span style={{ fontSize: `${fs}px`, fontWeight: 800, wordBreak: 'break-word' }}>
            {product.colourName?.trim() || ''}
          </span>
        </div>
      )
    );
  }

  // 6. MRP
  if (layout.mrp?.visible !== false) {
    const fs = layout.mrp.fontSize || 19;
    const labelW = Math.round(fs * 3.1);
    const colonW = Math.round(fs * 0.65);
    parts.push(
      renderPartWrapper(
        'mrp',
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'grid',
            gridTemplateColumns: `${labelW}px ${colonW}px 1fr`,
            alignItems: 'center',
            fontFamily: "'Plus Jakarta Sans', 'Arial', sans-serif",
            lineHeight: 1.15,
            color: layout.mrp.color || '#0B0F19',
          }}
        >
          <span style={{ fontSize: `${Math.max(8, fs * 0.9)}px`, fontWeight: 800 }}>MRP</span>
          <span style={{ fontSize: `${Math.max(8, fs * 0.9)}px`, fontWeight: 800 }}>:</span>
          <span style={{ fontSize: `${fs}px`, fontWeight: 800, whiteSpace: 'nowrap' }}>
            {formatBoxMrp(product)}
          </span>
        </div>
      )
    );
  }

  // 7. Sizes Matrix (all sizes + boxes grouped together)
  if (sizes.length > 0 && layout.sizes?.visible !== false) {
    const fs = layout.sizes.fontSize || 12;
    const gap = Math.max(1.5, Math.round(fs * 0.2));
    const boxH = Math.max(12, Math.round(fs * 1.7));
    parts.push(
      renderPartWrapper(
        'sizes',
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'grid',
            gridTemplateColumns: `repeat(${sizes.length}, minmax(0, 1fr))`,
            gap: `${gap}px`,
            alignContent: 'center',
          }}
        >
          {sizes.map((sz, i) => {
            const mark = marks[sz] || '';
            return (
              <div
                key={`${sz}-${i}`}
                onPointerDown={
                  interactive && onToggleSizeMark
                    ? (e) => startPointerAction(e, 'sizes', 'move', () => onToggleSizeMark(sz))
                    : undefined
                }
                title={interactive ? 'Drag to move sizes, or click box to mark | / ✕' : undefined}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: `${gap}px`,
                }}
              >
                <div
                  style={{
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    textAlign: 'center',
                    fontWeight: 800,
                    fontSize: `${fs}px`,
                    padding: `${Math.max(2, Math.round(fs * 0.22))}px 1px`,
                    lineHeight: 1.1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sz}
                </div>
                <div
                  style={{
                    border: '1.5px solid #0B0F19',
                    background: '#FFFFFF',
                    height: `${boxH}px`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: `${Math.round(fs * 1.12)}px`,
                    fontWeight: 800,
                    color: mark === 'X' ? '#047857' : '#0F172A',
                  }}
                >
                  {mark === '/' ? '|' : mark === 'X' ? '✕' : ''}
                </div>
              </div>
            );
          })}
        </div>
      )
    );
  }

  // 8. Manufactured By
  if (product.manufacturer?.trim() && layout.manufacturedBy?.visible !== false) {
    const fs = layout.manufacturedBy.fontSize || 11;
    const align = layout.manufacturedBy.align || 'left';
    parts.push(
      renderPartWrapper(
        'manufacturedBy',
        <div
          style={{
            width: '100%',
            height: '100%',
            fontSize: `${fs}px`,
            fontWeight: 800,
            color: layout.manufacturedBy.color || '#0B0F19',
            lineHeight: 1.18,
            textTransform: 'uppercase',
            display: 'flex',
            alignItems: 'center',
            justifyContent: getFlexAlign(align),
            textAlign: align,
          }}
        >
          MANUFACTURED BY : {product.manufacturer}
        </div>
      )
    );
  }

  // 9. Date of Mfg
  if (product.mfgDate?.trim() && layout.mfgDate?.visible !== false) {
    const fs = layout.mfgDate.fontSize || 10.5;
    const align = layout.mfgDate.align || 'left';
    parts.push(
      renderPartWrapper(
        'mfgDate',
        <div
          style={{
            width: '100%',
            height: '100%',
            fontSize: `${fs}px`,
            fontWeight: 800,
            color: layout.mfgDate.color || '#0B0F19',
            lineHeight: 1.18,
            textTransform: 'uppercase',
            display: 'flex',
            alignItems: 'center',
            justifyContent: getFlexAlign(align),
            textAlign: align,
          }}
        >
          DATE OF MFG : {product.mfgDate}
        </div>
      )
    );
  }

  // 10. Made in India
  if (product.originText?.trim() && layout.madeInIndia?.visible !== false) {
    const fs = layout.madeInIndia.fontSize || 13;
    const align = layout.madeInIndia.align || 'left';
    parts.push(
      renderPartWrapper(
        'madeInIndia',
        <div
          style={{
            width: '100%',
            height: '100%',
            fontSize: `${fs}px`,
            fontWeight: 800,
            color: layout.madeInIndia.color || '#0B0F19',
            lineHeight: 1.18,
            textTransform: 'uppercase',
            display: 'flex',
            alignItems: 'center',
            justifyContent: getFlexAlign(align),
            textAlign: align,
          }}
        >
          {product.originText}
        </div>
      )
    );
  }

  // 11. QR Code
  if (product.showQr && qrUrl && layout.qr?.visible !== false) {
    parts.push(
      renderPartWrapper(
        'qr',
        <img
          src={qrUrl}
          alt="Product QR"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      )
    );
  }

  // 12. User-Created Custom Text / Badge Elements
  for (const el of customElements) {
    if (el.visible === false) continue;
    const resolved = resolveCustomElementText(el.text, product);
    const align = el.align || 'left';
    parts.push(
      renderBoxShell(
        `ce:${el.id}`,
        el,
        el.label || 'Custom Text',
        <div
          style={{
            width: '100%',
            height: '100%',
            fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
            fontSize: `${el.fontSize || 13}px`,
            fontWeight: el.bold === false ? 500 : 800,
            color: el.color || '#0B0F19',
            lineHeight: 1.18,
            textTransform: el.uppercase ? 'uppercase' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: getFlexAlign(align),
            textAlign: align,
            padding: el.bgColor && el.bgColor !== 'transparent' ? '0 6px' : 0,
            borderRadius: `${el.borderRadius || 0}px`,
            border: el.borderColor ? `1.5px solid ${el.borderColor}` : 'none',
            boxSizing: 'border-box',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {resolved}
        </div>
      )
    );
  }

  const cardBgColor = design.cardBgColor || '#FFFFFF';
  const borderColor = design.frameBorderColor || '#0B0F19';
  const borderWidth = Number.isFinite(Number(design.frameBorderWidth))
    ? Number(design.frameBorderWidth)
    : 1.5;
  const borderStyle = design.frameBorderStyle === 'dashed' ? 'dashed' : 'solid';
  const frameRadius = Math.max(0, Number(design.frameRadius) || 0);
  const hasCustomBorder =
    Boolean(design.frameBorderColor && design.frameBorderColor !== '#0B0F19') ||
    Number(design.frameBorderWidth) !== 1.5 ||
    design.frameBorderStyle === 'dashed';

  return (
    <div
      ref={cardRef}
      onPointerDown={(e) => {
        if (interactive && onSelectPart && e.target === cardRef.current) {
          onSelectPart(null);
        }
      }}
      style={{
        width: '100%',
        height: '100%',
        background: cardBgColor,
        color: '#0B0F19',
        position: 'relative',
        borderRadius: `${frameRadius}px`,
        ...(design.showBorderFrame
          ? hasCustomBorder
            ? { border: `${borderWidth}px ${borderStyle} ${borderColor}` }
            : {
                borderTop: '2.5px solid #0B0F19',
                borderRight: '1.5px solid #0B0F19',
                borderBottom: '1.5px solid #0B0F19',
                borderLeft: '1.5px solid #0B0F19',
              }
          : { border: '1px solid #E2E8F0' }),
        boxSizing: 'border-box',
        fontFamily: "'Inter', 'Arial', sans-serif",
        overflow: interactive ? 'visible' : 'hidden',
      }}
    >
      {parts}
    </div>
  );
}

export function MinimalTagInner({ product, design, logicalW, logicalH }) {
  const [qrUrl, setQrUrl] = useState('');
  const qrPayload = product.qrCustomText?.trim() || buildDefaultQrPayload(product);

  useEffect(() => {
    let active = true;
    if (!product.showQr) {
      setQrUrl('');
      return;
    }
    generateQrDataUrl(qrPayload, 200)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload, product.showQr]);

  const minSide = Math.min(logicalW, logicalH);
  const fScale = (minSide / 260) * ((design.fontScale || 100) / 100);
  const pad = Math.round(((design.padding ?? 16) / 100) * minSide * 0.22);
  const sizes = design.showSizeLabel ? product.sizes || [] : [];

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#FFFFFF',
        color: '#0B0F19',
        border: '2px solid #0B0F19',
        padding: `${pad}px`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: `${Math.max(6, 8 * fScale)}px`,
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span
          style={{
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontSize: `${Math.max(12, 16 * fScale)}px`,
            fontWeight: 800,
            textTransform: 'uppercase',
          }}
        >
          {product.brandTitle?.trim() || ''}
        </span>
        {product.article?.trim() && (
          <span
            style={{
              fontSize: `${Math.max(9, 11 * fScale)}px`,
              fontWeight: 700,
              background: '#0B0F19',
              color: '#FFFFFF',
              padding: '2px 7px',
              borderRadius: '4px',
            }}
          >
            {product.article}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          background: '#F8FAFC',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          border: '1px solid #E2E8F0',
        }}
      >
        {product.photo ? (
          <img
            src={product.photo}
            alt={product.article}
            style={{
              width: '100%',
              height: '100%',
              objectFit: product.photoFit || 'contain',
              transform: `scale(${product.photoZoom || 1}) rotate(${product.photoRotate || 0}deg)`,
            }}
          />
        ) : (
          <span style={{ fontSize: 11, color: '#94A3B8' }}>No Photo</span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: `${Math.max(9, 11 * fScale)}px`, fontWeight: 700, color: '#475569' }}>
            COLOUR: <span style={{ color: '#0B0F19' }}>{product.colourName?.trim() || ''}</span>
          </div>
          <div
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: `${Math.max(14, 19 * fScale)}px`,
              fontWeight: 800,
              marginTop: 2,
            }}
          >
            MRP: {formatBoxMrp(product)}
          </div>
          {sizes.length > 0 && (
            <div style={{ fontSize: `${Math.max(8, 10 * fScale)}px`, fontWeight: 700, marginTop: 3 }}>
              SIZES: {sizes.join(' · ')}
            </div>
          )}
          {product.originText?.trim() && (
            <div style={{ fontSize: `${Math.max(7.5, 9 * fScale)}px`, fontWeight: 700, color: '#64748B', marginTop: 2 }}>
              {product.originText}
            </div>
          )}
        </div>

        {product.showQr && qrUrl && (
          <img
            src={qrUrl}
            alt="QR"
            style={{
              width: `${Math.max(32, 46 * fScale)}px`,
              height: `${Math.max(32, 46 * fScale)}px`,
              flexShrink: 0,
            }}
          />
        )}
      </div>
    </div>
  );
}

export function getPreviewScale(width, height, unit, maxW, maxH, printMode) {
  const logicalW = toLogicalPixels(width, unit);
  const logicalH = toLogicalPixels(height, unit);
  const scale = printMode ? 1 : Math.min(maxW / logicalW, maxH / logicalH, 1.35);
  return { logicalW, logicalH, scale };
}
