import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  Move,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { DEFAULT_DESIGN } from '../constants';
import {
  BOX_PART_LABELS,
  createCustomElement,
  mergeBoxLayout,
} from '../templates/boxLayoutDefaults';
import ProductCardPreview from './ProductCardPreview';

const ALL_PART_KEYS = Object.keys(BOX_PART_LABELS);

const BG_SWATCHES = ['#FFFFFF', '#FFFBEB', '#EFF6FF', '#F8FAFC', '#FEF2F2', '#0F172A'];
const TEXT_SWATCHES = ['#0B0F19', '#1E3A8A', '#DC2626', '#047857', '#B45309', '#FFFFFF'];

function makeMinimalStarterLayout(baseLayout) {
  const next = mergeBoxLayout(baseLayout);
  const keepVisible = new Set(['photo', 'artNo', 'mrp', 'qr']);
  for (const key of Object.keys(next)) {
    next[key] = { ...next[key], visible: keepVisible.has(key) };
  }
  return next;
}

function makeBlankStarterLayout(baseLayout) {
  const next = mergeBoxLayout(baseLayout);
  for (const key of Object.keys(next)) {
    next[key] = { ...next[key], visible: false };
  }
  return next;
}

function buildInitialDraft(mode, editingEntry, baseDesign) {
  const clonedSource = editingEntry ? editingEntry.design : baseDesign || DEFAULT_DESIGN;
  const parsed = JSON.parse(JSON.stringify(clonedSource));
  return {
    ...DEFAULT_DESIGN,
    ...parsed,
    templateId: 'box-label',
    boxLayout: mergeBoxLayout(parsed.boxLayout),
    customElements: Array.isArray(parsed.customElements)
      ? parsed.customElements.map((c) => createCustomElement(c))
      : [],
    cardBgColor: parsed.cardBgColor || '#FFFFFF',
    frameBorderColor: parsed.frameBorderColor || '#0B0F19',
    frameBorderWidth: Number.isFinite(Number(parsed.frameBorderWidth))
      ? Number(parsed.frameBorderWidth)
      : 1.5,
    frameBorderStyle: parsed.frameBorderStyle === 'dashed' ? 'dashed' : 'solid',
    frameRadius: Math.max(0, Number(parsed.frameRadius) || 0),
  };
}

export default function DesignBuilderModal({
  isOpen,
  onClose,
  mode = 'create', // 'create' | 'edit'
  editingEntry = null,
  currentDesign,
  previewProduct,
  onSaveDesign,
  showToast,
}) {
  const [designName, setDesignName] = useState('');
  const [draftDesign, setDraftDesign] = useState(() =>
    buildInitialDraft(mode, editingEntry, currentDesign)
  );
  const [activeTab, setActiveTab] = useState('elements'); // 'elements' | 'custom' | 'style'
  const [selectedPart, setSelectedPart] = useState('artNo');
  const [mobileCanvasExpanded, setMobileCanvasExpanded] = useState(false);
  const [viewportW, setViewportW] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const nextDraft = buildInitialDraft(mode, editingEntry, currentDesign);
    setDraftDesign(nextDraft);
    setDesignName(
      editingEntry
        ? editingEntry.name
        : mode === 'create'
          ? `Custom Design (${nextDraft.width}×${nextDraft.height} ${nextDraft.unit})`
          : 'Custom Box Label'
    );
    setActiveTab('elements');
    setSelectedPart('artNo');
    setMobileCanvasExpanded(false);
  }, [isOpen, mode, editingEntry, currentDesign]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const layout = mergeBoxLayout(draftDesign.boxLayout);
  const customElements = draftDesign.customElements || [];

  const isCustomSelected = String(selectedPart || '').startsWith('ce:');
  const selectedCustomId = isCustomSelected ? String(selectedPart).slice(3) : null;
  const selectedCustomEl = isCustomSelected
    ? customElements.find((c) => c.id === selectedCustomId) || null
    : null;
  const selectedStdBox = !isCustomSelected && selectedPart ? layout[selectedPart] : null;

  const updateStdBox = (key, patch) => {
    setDraftDesign((d) => ({
      ...d,
      boxLayout: {
        ...mergeBoxLayout(d.boxLayout),
        [key]: { ...mergeBoxLayout(d.boxLayout)[key], ...patch },
      },
    }));
  };

  const updateCustomEl = (id, patch) => {
    setDraftDesign((d) => ({
      ...d,
      customElements: (d.customElements || []).map((el) =>
        el.id === id ? { ...el, ...patch } : el
      ),
    }));
  };

  const handleApplyStarter = (starterType) => {
    if (starterType === 'clone') {
      setDraftDesign((d) => ({
        ...d,
        boxLayout: mergeBoxLayout(currentDesign?.boxLayout),
        customElements: Array.isArray(currentDesign?.customElements)
          ? currentDesign.customElements.map((c) => createCustomElement({ ...c, id: undefined }))
          : [],
      }));
      setSelectedPart('artNo');
      showToast('Cloned current label layout');
    } else if (starterType === 'minimal') {
      setDraftDesign((d) => ({
        ...d,
        boxLayout: makeMinimalStarterLayout(currentDesign?.boxLayout),
        customElements: [],
      }));
      setSelectedPart('artNo');
      showToast('Loaded Minimal Label starter');
    } else if (starterType === 'blank') {
      const heading = createCustomElement({
        label: 'Heading',
        text: '{{BRAND}} — {{ARTICLE}}',
        x: 24,
        y: 20,
        w: 240,
        h: 34,
        fontSize: 18,
        bold: true,
        uppercase: true,
      });
      setDraftDesign((d) => ({
        ...d,
        boxLayout: makeBlankStarterLayout(d.boxLayout),
        customElements: [heading],
      }));
      setSelectedPart(`ce:${heading.id}`);
      setActiveTab('custom');
      showToast('Started blank label canvas with sample heading');
    }
  };

  const handleAddCustomElement = (presetType) => {
    const count = customElements.length + 1;
    let created;
    if (presetType === 'badge') {
      created = createCustomElement({
        label: `Badge ${count}`,
        text: 'NEW ARRIVAL',
        x: 24,
        y: 24 + ((count * 16) % 120),
        w: 136,
        h: 28,
        fontSize: 12,
        color: '#FFFFFF',
        bgColor: '#0B0F19',
        borderRadius: 6,
        align: 'center',
        bold: true,
        uppercase: true,
      });
    } else if (presetType === 'box') {
      created = createCustomElement({
        label: `Border Box ${count}`,
        text: '',
        x: 20,
        y: 20 + ((count * 14) % 100),
        w: 180,
        h: 64,
        bgColor: 'transparent',
        borderColor: '#0B0F19',
        borderRadius: 4,
      });
    } else {
      created = createCustomElement({
        label: `Text ${count}`,
        text: 'HANDLE WITH CARE',
        x: 24,
        y: 24 + ((count * 16) % 120),
        w: 190,
        h: 28,
        fontSize: 13,
        color: '#0B0F19',
        bgColor: 'transparent',
        align: 'left',
        bold: true,
      });
    }
    setDraftDesign((d) => ({
      ...d,
      customElements: [...(d.customElements || []), created],
    }));
    setSelectedPart(`ce:${created.id}`);
    setActiveTab('custom');
  };

  const handleRemoveCustomEl = (id) => {
    setDraftDesign((d) => ({
      ...d,
      customElements: (d.customElements || []).filter((el) => el.id !== id),
    }));
    if (selectedPart === `ce:${id}`) {
      setSelectedPart(null);
    }
  };

  const handleCommit = (asNewCopy = false) => {
    const cleanName =
      designName.trim() ||
      `Custom (${draftDesign.width}×${draftDesign.height} ${draftDesign.unit})`;
    const cleanDesign = {
      ...draftDesign,
      templateId: 'box-label',
      width: Math.max(1, Number(draftDesign.width) || 14),
      height: Math.max(1, Number(draftDesign.height) || 7),
    };
    onSaveDesign({
      id: !asNewCopy && editingEntry ? editingEntry.id : null,
      name: asNewCopy && editingEntry ? `${cleanName} (Copy)` : cleanName,
      design: cleanDesign,
      asNew: asNewCopy || !editingEntry,
    });
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-builder-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="catalog-modal design-builder-modal">
        <div className="catalog-modal-header">
          <div>
            <h3 id="design-builder-title" className="catalog-modal-title">
              <LayoutTemplate size={18} color="#2563EB" />{' '}
              {editingEntry ? `Edit Label Design: ${editingEntry.name}` : 'Create Custom Label Design'}
            </h3>
            <div className="catalog-modal-subtitle">
              Show/hide fields, add custom text or badges, style colors &amp; borders, and drag/resize parts visually
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close design builder"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className={`design-builder-body ${mobileCanvasExpanded ? 'mobile-canvas-expanded' : ''}`}>
          {/* Left Controls Pane */}
          <div className="design-builder-controls">
            {/* Design Name & Dimensions */}
            <div className="design-builder-card">
              <div className="field" style={{ marginBottom: 10 }}>
                <label className="field-label" htmlFor="db-design-name">
                  Design Name
                </label>
                <input
                  id="db-design-name"
                  className="input"
                  placeholder="e.g. Custom Carton Sticker"
                  value={designName}
                  onChange={(e) => setDesignName(e.target.value)}
                />
              </div>

              <div className="grid-3" style={{ gap: 6 }}>
                <div>
                  <label className="field-label" htmlFor="db-width">
                    Width
                  </label>
                  <input
                    id="db-width"
                    type="number"
                    min="1"
                    step="any"
                    className="input"
                    value={draftDesign.width}
                    onChange={(e) =>
                      setDraftDesign((d) => ({
                        ...d,
                        width: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="db-height">
                    Height
                  </label>
                  <input
                    id="db-height"
                    type="number"
                    min="1"
                    step="any"
                    className="input"
                    value={draftDesign.height}
                    onChange={(e) =>
                      setDraftDesign((d) => ({
                        ...d,
                        height: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="db-unit">
                    Unit
                  </label>
                  <select
                    id="db-unit"
                    className="select"
                    value={draftDesign.unit}
                    onChange={(e) => setDraftDesign((d) => ({ ...d, unit: e.target.value }))}
                  >
                    <option value="cm">cm</option>
                    <option value="mm">mm</option>
                    <option value="in">in</option>
                    <option value="px">px</option>
                  </select>
                </div>
              </div>

              {!editingEntry && (
                <div className="preset-tabs" style={{ marginTop: 10, marginBottom: 0 }}>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => handleApplyStarter('clone')}
                  >
                    Clone Current
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => handleApplyStarter('minimal')}
                  >
                    Minimal (Photo/Art/MRP/QR)
                  </button>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => handleApplyStarter('blank')}
                  >
                    Blank Canvas
                  </button>
                </div>
              )}
            </div>

            {/* Section Tabs */}
            <div className="segmented-3">
              <button
                type="button"
                className={`seg-btn ${activeTab === 'elements' ? 'active' : ''}`}
                onClick={() => setActiveTab('elements')}
              >
                Elements
              </button>
              <button
                type="button"
                className={`seg-btn ${activeTab === 'custom' ? 'active' : ''}`}
                onClick={() => setActiveTab('custom')}
              >
                Custom ({customElements.length})
              </button>
              <button
                type="button"
                className={`seg-btn ${activeTab === 'style' ? 'active' : ''}`}
                onClick={() => setActiveTab('style')}
              >
                Card Style
              </button>
            </div>

            {activeTab === 'elements' && (
              <div className="design-builder-card">
                <div className="field-label" style={{ marginBottom: 8 }}>
                  <span>Show / Hide Standard Fields</span>
                  <span className="field-hint">Tap row to style</span>
                </div>
                <div className="db-parts-list">
                  {ALL_PART_KEYS.map((key) => {
                    const box = layout[key];
                    const visible = box.visible !== false;
                    const active = selectedPart === key;
                    return (
                      <div
                        key={key}
                        className={`db-part-row ${active ? 'active' : ''}`}
                        onClick={() => setSelectedPart(key)}
                      >
                        <button
                          type="button"
                          className={`db-vis-btn ${visible ? 'on' : ''}`}
                          title={visible ? 'Hide element' : 'Show element'}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateStdBox(key, { visible: !visible });
                          }}
                        >
                          {visible ? <Eye size={13} /> : <EyeOff size={13} />}
                        </button>
                        <span className="db-part-name">{BOX_PART_LABELS[key]}</span>
                        {typeof box.fontSize === 'number' && (
                          <span className="db-part-meta">{box.fontSize}px</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {selectedStdBox && (
                  <div className="db-selected-inspector">
                    <div className="field-label" style={{ marginBottom: 8 }}>
                      <span>Style: {BOX_PART_LABELS[selectedPart]}</span>
                    </div>
                    {typeof selectedStdBox.fontSize === 'number' && (
                      <div className="grid-2" style={{ gap: 8, marginBottom: 8 }}>
                        <div>
                          <label className="field-label">Font Size (px)</label>
                          <input
                            type="number"
                            min="6"
                            max="96"
                            step="0.5"
                            className="input"
                            value={selectedStdBox.fontSize}
                            onChange={(e) =>
                              updateStdBox(selectedPart, {
                                fontSize: Math.max(6, Number(e.target.value) || 6),
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className="field-label">Text Color</label>
                          <div className="colour-row">
                            <input
                              type="color"
                              className="swatch-input"
                              value={selectedStdBox.color || '#0B0F19'}
                              onChange={(e) =>
                                updateStdBox(selectedPart, { color: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => updateStdBox(selectedPart, { color: '#0B0F19' })}
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid-2" style={{ gap: 8 }}>
                      <div>
                        <label className="field-label">Fill Color</label>
                        <div className="colour-row">
                          <input
                            type="color"
                            className="swatch-input"
                            value={
                              selectedStdBox.bgColor && selectedStdBox.bgColor !== 'transparent'
                                ? selectedStdBox.bgColor
                                : '#FFFFFF'
                            }
                            onChange={(e) =>
                              updateStdBox(selectedPart, { bgColor: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => updateStdBox(selectedPart, { bgColor: 'transparent' })}
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="field-label">Align</label>
                        <div className="segmented-3">
                          {['left', 'center', 'right'].map((al) => (
                            <button
                              key={al}
                              type="button"
                              className={`seg-btn ${
                                (selectedStdBox.align || 'left') === al ? 'active' : ''
                              }`}
                              onClick={() => updateStdBox(selectedPart, { align: al })}
                            >
                              {al[0].toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'custom' && (
              <div className="design-builder-card">
                <div className="field-label" style={{ marginBottom: 8 }}>
                  <span>Custom Elements</span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => handleAddCustomElement('text')}
                  >
                    <Type size={13} /> + Custom Text
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => handleAddCustomElement('badge')}
                  >
                    <Sparkles size={13} /> + Badge Pill
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleAddCustomElement('box')}
                  >
                    <Plus size={13} /> + Border Box
                  </button>
                </div>

                {customElements.length === 0 ? (
                  <div className="field-hint">
                    No custom text or badges yet. Add custom text blocks, pills, or decorative border
                    boxes above.
                  </div>
                ) : (
                  <div className="db-parts-list" style={{ marginBottom: 10 }}>
                    {customElements.map((el) => {
                      const active = selectedPart === `ce:${el.id}`;
                      return (
                        <div
                          key={el.id}
                          className={`db-part-row ${active ? 'active' : ''}`}
                          onClick={() => setSelectedPart(`ce:${el.id}`)}
                        >
                          <button
                            type="button"
                            className={`db-vis-btn ${el.visible !== false ? 'on' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              updateCustomEl(el.id, { visible: el.visible === false });
                            }}
                          >
                            {el.visible !== false ? <Eye size={13} /> : <EyeOff size={13} />}
                          </button>
                          <span className="db-part-name">
                            {el.text ? el.text : el.label || 'Box'}
                          </span>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Delete custom element"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveCustomEl(el.id);
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedCustomEl && (
                  <div className="db-selected-inspector">
                    <div className="field" style={{ marginBottom: 8 }}>
                      <label className="field-label">Text Content</label>
                      <input
                        className="input"
                        placeholder="Leave empty for border-only box"
                        value={selectedCustomEl.text || ''}
                        onChange={(e) =>
                          updateCustomEl(selectedCustomEl.id, { text: e.target.value })
                        }
                      />
                      <div className="preset-tabs" style={{ marginTop: 6, marginBottom: 0 }}>
                        {['{{ARTICLE}}', '{{BRAND}}', '{{MRP}}', '{{COLOUR}}', '{{DATE}}'].map(
                          (tok) => (
                            <button
                              key={tok}
                              type="button"
                              className="chip-btn"
                              style={{ padding: '2px 7px', fontSize: 10 }}
                              onClick={() =>
                                updateCustomEl(selectedCustomEl.id, {
                                  text: `${selectedCustomEl.text ? `${selectedCustomEl.text} ` : ''}${tok}`,
                                })
                              }
                            >
                              {tok}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <div className="grid-2" style={{ gap: 8, marginBottom: 8 }}>
                      <div>
                        <label className="field-label">Font Size (px)</label>
                        <input
                          type="number"
                          min="6"
                          max="96"
                          className="input"
                          value={selectedCustomEl.fontSize || 13}
                          onChange={(e) =>
                            updateCustomEl(selectedCustomEl.id, {
                              fontSize: Math.max(6, Number(e.target.value) || 6),
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className="field-label">Text Color</label>
                        <div className="colour-row">
                          <input
                            type="color"
                            className="swatch-input"
                            value={selectedCustomEl.color || '#0B0F19'}
                            onChange={(e) =>
                              updateCustomEl(selectedCustomEl.id, { color: e.target.value })
                            }
                          />
                          <div className="swatch-presets" style={{ marginTop: 0 }}>
                            {TEXT_SWATCHES.slice(0, 4).map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                className="swatch-dot"
                                style={{ backgroundColor: hex }}
                                onClick={() =>
                                  updateCustomEl(selectedCustomEl.id, { color: hex })
                                }
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid-2" style={{ gap: 8, marginBottom: 8 }}>
                      <div>
                        <label className="field-label">Fill Color</label>
                        <div className="colour-row">
                          <input
                            type="color"
                            className="swatch-input"
                            value={
                              selectedCustomEl.bgColor && selectedCustomEl.bgColor !== 'transparent'
                                ? selectedCustomEl.bgColor
                                : '#FFFFFF'
                            }
                            onChange={(e) =>
                              updateCustomEl(selectedCustomEl.id, { bgColor: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              updateCustomEl(selectedCustomEl.id, { bgColor: 'transparent' })
                            }
                          >
                            None
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="field-label">Border Color</label>
                        <div className="colour-row">
                          <input
                            type="color"
                            className="swatch-input"
                            value={selectedCustomEl.borderColor || '#0B0F19'}
                            onChange={(e) =>
                              updateCustomEl(selectedCustomEl.id, { borderColor: e.target.value })
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              updateCustomEl(selectedCustomEl.id, { borderColor: '' })
                            }
                          >
                            None
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid-2" style={{ gap: 8 }}>
                      <div>
                        <label className="field-label">Alignment</label>
                        <div className="segmented-3">
                          {['left', 'center', 'right'].map((al) => (
                            <button
                              key={al}
                              type="button"
                              className={`seg-btn ${
                                (selectedCustomEl.align || 'left') === al ? 'active' : ''
                              }`}
                              onClick={() => updateCustomEl(selectedCustomEl.id, { align: al })}
                            >
                              {al[0].toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="field-label">Radius (px)</label>
                        <input
                          type="number"
                          min="0"
                          max="40"
                          className="input"
                          value={selectedCustomEl.borderRadius || 0}
                          onChange={(e) =>
                            updateCustomEl(selectedCustomEl.id, {
                              borderRadius: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={selectedCustomEl.bold !== false}
                          onChange={(e) =>
                            updateCustomEl(selectedCustomEl.id, { bold: e.target.checked })
                          }
                        />
                        Bold
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedCustomEl.uppercase)}
                          onChange={(e) =>
                            updateCustomEl(selectedCustomEl.id, { uppercase: e.target.checked })
                          }
                        />
                        UPPERCASE
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'style' && (
              <div className="design-builder-card">
                <div className="field">
                  <label className="field-label">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Palette size={13} color="#2563EB" /> Label Background
                    </span>
                  </label>
                  <div className="colour-row">
                    <input
                      type="color"
                      className="swatch-input"
                      value={draftDesign.cardBgColor || '#FFFFFF'}
                      onChange={(e) =>
                        setDraftDesign((d) => ({ ...d, cardBgColor: e.target.value }))
                      }
                    />
                    <div className="swatch-presets" style={{ marginTop: 0 }}>
                      {BG_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={`swatch-dot ${
                            (draftDesign.cardBgColor || '#FFFFFF').toUpperCase() === hex
                              ? 'active'
                              : ''
                          }`}
                          style={{ backgroundColor: hex }}
                          onClick={() => setDraftDesign((d) => ({ ...d, cardBgColor: hex }))}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <label className="toggle-row" style={{ cursor: 'pointer' }}>
                  <span>Outer Label Border Frame</span>
                  <input
                    type="checkbox"
                    checked={Boolean(draftDesign.showBorderFrame)}
                    onChange={(e) =>
                      setDraftDesign((d) => ({ ...d, showBorderFrame: e.target.checked }))
                    }
                  />
                </label>

                {draftDesign.showBorderFrame && (
                  <div className="grid-3" style={{ gap: 6, marginTop: 8 }}>
                    <div>
                      <label className="field-label">Border Color</label>
                      <input
                        type="color"
                        className="swatch-input"
                        style={{ width: '100%' }}
                        value={draftDesign.frameBorderColor || '#0B0F19'}
                        onChange={(e) =>
                          setDraftDesign((d) => ({ ...d, frameBorderColor: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Width (px)</label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        step="0.5"
                        className="input"
                        value={draftDesign.frameBorderWidth ?? 1.5}
                        onChange={(e) =>
                          setDraftDesign((d) => ({
                            ...d,
                            frameBorderWidth: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Style</label>
                      <select
                        className="select"
                        value={draftDesign.frameBorderStyle || 'solid'}
                        onChange={(e) =>
                          setDraftDesign((d) => ({ ...d, frameBorderStyle: e.target.value }))
                        }
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="field" style={{ marginTop: 10 }}>
                  <div className="field-label">
                    <span>Corner Radius</span>
                    <span className="field-hint">{draftDesign.frameRadius || 0} px</span>
                  </div>
                  <div className="slider-row">
                    <input
                      type="range"
                      min="0"
                      max="28"
                      value={draftDesign.frameRadius || 0}
                      onChange={(e) =>
                        setDraftDesign((d) => ({ ...d, frameRadius: Number(e.target.value) }))
                      }
                    />
                  </div>
                </div>

                <label className="toggle-row" style={{ cursor: 'pointer', marginTop: 6 }}>
                  <span>Show Size Boxes Grid</span>
                  <input
                    type="checkbox"
                    checked={Boolean(draftDesign.showSizeLabel)}
                    onChange={(e) =>
                      setDraftDesign((d) => ({ ...d, showSizeLabel: e.target.checked }))
                    }
                  />
                </label>

                <label className="toggle-row" style={{ cursor: 'pointer' }}>
                  <span>Snap Drag to Grid (4 px)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(draftDesign.snapToGrid)}
                    onChange={(e) =>
                      setDraftDesign((d) => ({ ...d, snapToGrid: e.target.checked }))
                    }
                  />
                </label>
              </div>
            )}
          </div>

          {/* Right Live Interactive Preview Pane */}
          <div className="design-builder-preview-col">
            <div className="arrange-toolbar" style={{ marginBottom: 8 }}>
              <div className="arrange-hint">
                <Move size={13} color="#2563EB" />
                <span>
                  {viewportW <= 768
                    ? `Drag/tap parts · ${draftDesign.width}×${draftDesign.height} ${draftDesign.unit}`
                    : `Drag elements or corner handles right here · ${draftDesign.width}×${draftDesign.height} ${draftDesign.unit}`}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-soft db-mobile-toggle"
                onClick={() => setMobileCanvasExpanded((v) => !v)}
              >
                {mobileCanvasExpanded ? (
                  <>
                    <Minimize2 size={12} /> Show Controls
                  </>
                ) : (
                  <>
                    <Maximize2 size={12} /> Full Canvas
                  </>
                )}
              </button>
            </div>
            <div className="canvas-viewport design-builder-viewport">
              <ProductCardPreview
                product={previewProduct}
                design={draftDesign}
                maxPreviewWidth={viewportW <= 900 ? Math.max(200, viewportW - 48) : 560}
                maxPreviewHeight={viewportW <= 900 ? (mobileCanvasExpanded ? 360 : 126) : 400}
                interactive
                selectedPart={selectedPart}
                onSelectPart={(key) => {
                  setSelectedPart(key);
                  if (key && String(key).startsWith('ce:')) {
                    setActiveTab('custom');
                  }
                }}
                onChangeBoxLayout={(nextLayout) =>
                  setDraftDesign((d) => ({ ...d, boxLayout: nextLayout }))
                }
                onChangeCustomElements={(nextCustom) =>
                  setDraftDesign((d) => ({ ...d, customElements: nextCustom }))
                }
              />
            </div>
          </div>
        </div>

        <div className="catalog-modal-footer">
          <div className="catalog-modal-summary">
            Works automatically in Single Card, PNG/PDF export &amp; Print Sheets
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            {editingEntry && (
              <button type="button" className="btn btn-soft" onClick={() => handleCommit(true)}>
                <Copy size={14} /> Save as New Copy
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => handleCommit(false)}>
              <Check size={15} /> {editingEntry ? 'Save Design Changes' : 'Create & Use Design'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
