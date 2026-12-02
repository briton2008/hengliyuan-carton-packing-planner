import { translateProjectTree } from "./project-tools-view.jsx";
import { projectTranslator } from "./project-tools-locale.mjs";
import { toolsContentLanguage, toolsPath } from "./sweetener-tools-locale.mjs";
import React, { useEffect, useId, useState } from "react";
import { ArrowRight, Box, Clipboard, Plus, Printer, RotateCcw, Trash2 } from "lucide-react";
import {
  CARTON_PRESETS,
  calculatePacking,
  innerFromOuter,
  layerLabels,
  newPackingData,
  newPackingItem,
  packingNumber as n,
  packingReport,
  recommendCartonSizes,
  rotationLabels,
} from "./carton-packing-model.mjs";
import { cartonDescription, cartonFaqs, cartonTitle } from "./carton-packing-content.mjs";
import PackingScene, { packingColors } from "./carton-packing-scene.jsx";
import CompanyToolDocument from "./company-tool-document.jsx";
import { consumeToolHandoff, downloadCsv, downloadJson, readJsonFile, setToolHandoff } from "./tool-suite-utils.mjs";
import { ToolFileActions, ToolHandoffBanner, ToolMobileStickyBar, ToolPresetBar, ToolSuiteBar } from "./tool-suite-bar.jsx";
import "./oem-configurator.css";
import "./carton-packing.css";
import "./tool-suite-v2.css";

function Field({ label, value, onChange, error, unit, step = "0.01", zero = false }) {
  const id = useId();
  return (
    <div className="packing-field">
      <label htmlFor={id}>{label}</label>
      <div className="packing-number">
        <input id={id} type="number" min={zero ? 0 : step} step={step} inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={`${id}-unit${error ? " " + id + "-error" : ""}`} />
        <span id={id + "-unit"}>{unit}</span>
      </div>
      {error && <small id={id + "-error"} className="packing-error">{error}</small>}
    </div>
  );
}

export default function CartonPacking({ onInquiry, languageCode = "EN" }) {
  const tr = projectTranslator(languageCode);
  const isZh = ["CN", "TC"].includes(languageCode);
  const [data, setData] = useState(newPackingData);
  const [plan, setPlan] = useState(null);
  const [errors, setErrors] = useState([]);
  const [status, setStatus] = useState("");
  const [handoff, setHandoff] = useState(null);
  const [finderMode, setFinderMode] = useState(false);
  const [targetUnitsPerCarton, setTargetUnitsPerCarton] = useState("24");
  const [wallMm, setWallMm] = useState("6");
  const [recommendations, setRecommendations] = useState([]);

  useEffect(() => {
    const incoming = consumeToolHandoff("carton-packing-planner");
    if (incoming?.payload) {
      setHandoff(incoming);
      setData(cur => ({
        ...cur,
        project: incoming.payload.project || cur.project,
        order: incoming.payload.order ? String(incoming.payload.order) : cur.order,
        items: incoming.payload.items?.length
          ? incoming.payload.items.map(it => ({ ...newPackingItem(), ...it }))
          : cur.items,
      }));
    }
  }, []);

  const error = field => errors.find(e => e.field === field)?.message;
  function edit(next) { setData(next); setPlan(null); setErrors([]); setStatus(""); }
  const carton = (key, value) => edit({ ...data, carton: { ...data.carton, [key]: value } });
  const item = (index, key, value) => edit({ ...data, items: data.items.map((r, i) => i === index ? { ...r, [key]: value } : r) });

  function calculate(e) {
    e.preventDefault();
    try {
      const checked = calculatePacking(data);
      setErrors(checked.errors);
      setPlan(checked.result);
      setStatus(checked.errors.length ? "Check the marked inputs. Unknown measurements cannot be inferred." : "Plan calculated. Review the entered basis before sharing.");
      if (checked.result) requestAnimationFrame(() => document.getElementById("packing-result")?.scrollIntoView({ block: "start" }));
    } catch {
      setPlan(null);
      setStatus("This trial could not be validated. Check the measurements or use a smaller mixed trial.");
    }
  }

  function applyPreset(preset) {
    setFinderMode(false);
    edit({
      ...newPackingData(),
      mode: "grid",
      layers: preset.layers,
      order: preset.order,
      carton: { ...preset.carton },
      items: preset.items.map(it => ({ ...it })),
    });
    setStatus(isZh ? `已载入示例：${preset.labelZh}` : `Loaded example preset: ${preset.label}`);
  }

  function applyWallDeduction() {
    const inner = innerFromOuter(data.carton.outerLength, data.carton.outerWidth, data.carton.outerHeight, wallMm);
    if (!inner) {
      setStatus(isZh ? "请先在上方填写外箱长宽高，再扣除瓦楞壁厚。" : "Enter outside carton dimensions first to derive usable inside dimensions.");
      return;
    }
    edit({
      ...data,
      carton: {
        ...data.carton,
        length: String(inner.length),
        width: String(inner.width),
        height: String(inner.height),
      },
    });
    setStatus(isZh ? `已按单壁 ${wallMm} mm 扣减算出内径：${inner.length}×${inner.width}×${inner.height} mm` : `Derived usable interior (${wallMm} mm wall): ${inner.length}×${inner.width}×${inner.height} mm`);
  }

  function runSizeFinder() {
    const first = data.items[0];
    const recs = recommendCartonSizes(first, Number(targetUnitsPerCarton), first.rotation || "upright", data.layers === "floor" ? 1 : null, Number(wallMm));
    setRecommendations(recs);
    if (!recs.length) {
      setStatus(isZh ? "请先填写第 1 个单品的长宽高及每箱目标数量（1–200）。" : "Enter SKU 1 dimensions and a valid target count (1–200) first.");
    } else {
      setStatus(isZh ? `已生成 ${recs.length} 套最优纸箱尺寸推荐。` : `Generated ${recs.length} recommended carton sizes.`);
    }
  }

  function useRecommendedCarton(rec) {
    const nextData = {
      ...data,
      mode: "grid",
      layers: data.layers || "stack",
      carton: {
        ...data.carton,
        length: String(rec.inner.length),
        width: String(rec.inner.width),
        height: String(rec.inner.height),
        outerLength: String(rec.outer.length),
        outerWidth: String(rec.outer.width),
        outerHeight: String(rec.outer.height),
      },
      items: data.items.map((r, i) => (i === 0 ? { ...r, rotation: r.rotation || "upright" } : r)),
    };
    setFinderMode(false);
    const checked = calculatePacking(nextData);
    setData(nextData);
    setErrors(checked.errors);
    setPlan(checked.result);
    setStatus(isZh ? "已套用推荐纸箱并生成 3D 视图。" : "Applied recommended carton to 3D planner.");
  }

  function handleExportJson() {
    downloadJson("hengliyuan-carton-project", { tool: "carton-packing-planner", data });
    setStatus(isZh ? "装箱工程 (.json) 已保存到本地。" : "Carton project (.json) downloaded locally.");
  }

  async function handleImportJson(file) {
    const res = await readJsonFile(file);
    if (!res.ok || !res.data?.data?.carton) {
      setStatus(isZh ? "JSON 格式不匹配装箱工程文件。" : "Invalid carton project JSON file.");
      return;
    }
    edit({ ...newPackingData(), ...res.data.data });
    setStatus(isZh ? "已导入本地装箱工程。" : "Local carton project imported.");
  }

  function handleExportCsv() {
    if (!plan) return;
    downloadCsv(
      "hengliyuan-carton-plan.csv",
      ["SKU", "Units / Carton", "Remaining", "Utilization (%)", "Gross Mass (kg)", "Order Cartons", "Shipment Volume (m3)"],
      plan.items.map(r => [
        r.name,
        r.packed,
        r.remaining ?? "",
        plan.utilization.toFixed(1),
        plan.gross ?? "",
        plan.cartons ?? "",
        plan.shipmentCbm ?? "",
      ])
    );
    setStatus(isZh ? "装箱方案 CSV 已导出。" : "CSV exported.");
  }

  function handoffToContainer() {
    if (!plan) return;
    const outerL = plan.outer ? plan.outer[0] : plan.bin[0] + 2 * Number(wallMm || 6);
    const outerW = plan.outer ? plan.outer[2] : plan.bin[2] + 2 * Number(wallMm || 6);
    const outerH = plan.outer ? plan.outer[1] : plan.bin[1] + 2 * Number(wallMm || 6);
    setToolHandoff("container-loading-calculator", "carton-packing-planner", {
      project: plan.project,
      length: outerL,
      width: outerW,
      height: outerH,
      gross: plan.gross || "",
      net: plan.unitMass || "",
      units: plan.packed,
      order: plan.cartons || "",
      rotation: "upright",
      stacking: "stack",
    });
    window.location.assign(toolsPath(languageCode, "container-loading-calculator"));
  }

  const report = plan ? packingReport(plan, languageCode) : null;
  const kg = v => v === null ? "To confirm" : n(v) + " kg";
  async function copy() { try { await navigator.clipboard.writeText(report); setStatus("Planning record copied. Nothing has been submitted."); } catch { setStatus("Copy is unavailable here. Select the record and copy it manually."); } }
  function reset() { if (!window.confirm(tr("Clear the packing worksheet? Save any plan you need first."))) return; setData(newPackingData()); setPlan(null); setErrors([]); setRecommendations([]); setStatus(""); }

  return (
    <>
      {translateProjectTree(
        <div className="sweetener-tools-page oem-page packing-page" lang={toolsContentLanguage(languageCode)} dir="ltr">
          <div className="blend-container">
            <nav className="blend-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/tools/">Tools</a><span>/</span><span aria-current="page">Carton packing planner</span></nav>
            <ToolSuiteBar activeSlug="carton-packing-planner" languageCode={languageCode} />
            <header className="packing-hero"><p className="blend-eyebrow">HENGLIYUAN / PACKAGING TOOLS</p><h1>{cartonTitle}.</h1><p>From measured packs to a carton plan.<br />See the arrangement before discussing the packing specification.</p><span>Free to use · No login</span></header>
            {languageCode === "EN" && <a className="tool-workspace-jump" href="#carton-workspace">Start a carton plan</a>}
            <div className="oem-intro"><Box size={24} aria-hidden="true" /><p>{cartonDescription} Use fully packed retail units, such as one jar or one retail box of sticks. This tool does not infer dimensions from net fill.</p></div>
            <ToolHandoffBanner handoff={handoff} onDismiss={() => setHandoff(null)} languageCode={languageCode} />
            <ToolPresetBar presets={CARTON_PRESETS} onSelect={applyPreset} languageCode={languageCode} />
            <noscript><p>Enable JavaScript to calculate and view a plan. The method and planning guidance below remain available.</p></noscript>

            <div className="packing-workspace" id={languageCode === "EN" ? "carton-workspace" : undefined}>
              <form className="packing-form" onSubmit={calculate} noValidate>
                <div className="packing-toolbar"><strong>YOUR PACKING BASIS</strong><button type="button" onClick={reset}><RotateCcw size={15} aria-hidden="true" />Reset</button></div>
                <section className="packing-section">
                  <h2>01 / Choose the planning task</h2>
                  <div className="hly-mode-tabs" translate="no">
                    <button type="button" className={`hly-mode-tab${!finderMode && data.mode === "grid" ? " is-active" : ""}`} onClick={() => { setFinderMode(false); edit({ ...data, mode: "grid" }); }}>
                      {isZh ? "单品整箱规划" : "Single-SKU Grid"}
                    </button>
                    <button type="button" className={`hly-mode-tab${!finderMode && data.mode === "mixed" ? " is-active" : ""}`} onClick={() => { setFinderMode(false); edit({ ...data, mode: "mixed" }); }}>
                      {isZh ? "多规格混装试算" : "Mixed-SKU Trial"}
                    </button>
                    <button type="button" className={`hly-mode-tab${finderMode ? " is-active" : ""}`} onClick={() => setFinderMode(true)}>
                      {isZh ? "反推最优纸箱尺寸" : "Recommend Optimal Carton"}
                    </button>
                  </div>

                  <label className="packing-text">Project reference<input value={data.project} maxLength={120} onChange={e => edit({ ...data, project: e.target.value })} /></label>
                  {!finderMode && (
                    <label className="packing-text">Planning mode<select aria-label="Planning mode" value={data.mode} onChange={e => edit({ ...data, mode: e.target.value })}><option value="grid">Single-SKU regular grid + order cartons</option><option value="mixed">Mixed-SKU trial in one carton</option></select></label>
                  )}
                  <label className="packing-text">Layer rule<select aria-label="Layer rule" aria-invalid={!!error("layers")} value={data.layers} onChange={e => edit({ ...data, layers: e.target.value })}><option value="">Choose the permitted rule</option>{Object.entries(layerLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>{error("layers") && <p className="packing-error">{error("layers")}</p>}
                  <p className="packing-help">{data.mode === "grid" ? "Compare uniform orientations for one SKU. An optional order quantity gives a preliminary carton count." : "Attempt the entered units in one carton. Unplaced units are shown; no order-level carton total is inferred. Up to 120 units in a mixed browser trial."}</p>
                </section>

                {!finderMode && (
                  <section className="packing-section">
                    <h2>02 / Usable carton interior</h2>
                    <p className="packing-help">Measure inside after reserving space for packing materials and closures. Dimensions use mm, up to two decimals. No allowance is added automatically.</p>
                    <div className="packing-dimensions">{["length", "width", "height"].map(key => <Field key={key} label={`Carton inside ${key}`} value={data.carton[key]} onChange={v => carton(key, v)} error={error("carton." + key)} unit="mm" />)}</div>
                    <div className="packing-pair"><Field label="Carton + packing-material tare" value={data.carton.tare} onChange={v => carton("tare", v)} error={error("carton.tare")} unit="kg" step="0.0001" zero /><Field label="Maximum carton gross mass" value={data.carton.limit} onChange={v => carton("limit", v)} error={error("carton.limit")} unit="kg" step="0.0001" /></div>
                    <p className="packing-help">Weight fields are optional for geometry-only planning. To check a gross limit, enter measured tare and every unit's packaged gross mass. Unknown is not zero.</p>
                    <details className="packing-optional">
                      <summary>Outside carton dimensions for m³ (optional)</summary>
                      <p className="packing-help">Use matching L/W/H axes. Required for outside carton volume and single-SKU shipment m³.</p>
                      <div className="packing-dimensions">{["Length", "Width", "Height"].map(k => <Field key={k} label={`Carton outside ${k.toLowerCase()}`} value={data.carton["outer" + k]} onChange={v => carton("outer" + k, v)} error={error("carton.outer" + k)} unit="mm" />)}</div>
                      <div className="hly-v2-box" translate="no">
                        <div className="hly-v2-grid" style={{ marginTop: 0 }}>
                          <label>
                            {isZh ? "瓦楞纸板单壁厚度" : "Corrugated wall thickness"}
                            <select value={wallMm} onChange={e => setWallMm(e.target.value)}>
                              <option value="3">{isZh ? "3 层瓦楞 (3 mm)" : "3-ply single wall (3 mm)"}</option>
                              <option value="6">{isZh ? "5 层出口箱 (6 mm)" : "5-ply double wall (6 mm)"}</option>
                              <option value="8">{isZh ? "加厚 7 层箱 (8 mm)" : "Heavy 7-ply (8 mm)"}</option>
                            </select>
                          </label>
                        </div>
                        <div className="hly-v2-actions-row">
                          <button type="button" className="hly-v2-btn" onClick={applyWallDeduction}>
                            {isZh ? "按外尺寸自动扣减壁厚填入内径" : "Derive inside dims from outside"}
                          </button>
                        </div>
                      </div>
                    </details>
                  </section>
                )}

                <section className="packing-section">
                  <h2>03 / Packed units</h2>
                  <p className="packing-help">Measure the complete outside envelope, including caps or protrusions. For round jars, use diameter × diameter × height. Flexible packs need their actual filled thickness. Unit mass includes retail packaging.</p>
                  {(data.mode === "grid" || finderMode ? data.items.slice(0, 1) : data.items).map((r, i) => (
                    <fieldset className="packing-sku" key={i}>
                      <legend>SKU {i + 1}</legend>
                      <label className="packing-text">Unit reference<input aria-label={`SKU ${i + 1} reference`} value={r.name} maxLength={120} onChange={e => item(i, "name", e.target.value)} /></label>
                      <div className="packing-dimensions">{["length", "width", "height"].map(key => <Field key={key} label={`SKU ${i + 1} outside ${key}`} value={r[key]} onChange={v => item(i, key, v)} error={error(`items.${i}.${key}`)} unit="mm" />)}</div>
                      <div className="packing-pair"><Field label={`SKU ${i + 1} packaged unit gross mass`} value={r.mass} onChange={v => item(i, "mass", v)} error={error(`items.${i}.mass`)} unit="kg" step="0.0001" />{!finderMode && data.mode === "mixed" && <Field label={`SKU ${i + 1} trial quantity`} value={r.quantity} onChange={v => item(i, "quantity", v)} error={error(`items.${i}.quantity`)} unit="units" step="1" />}</div>
                      <label className="packing-text">Allowed orientation<select aria-label={`SKU ${i + 1} allowed orientation`} aria-invalid={!!error(`items.${i}.rotation`)} value={r.rotation} onChange={e => item(i, "rotation", e.target.value)}><option value="">Choose for this pack</option>{Object.entries(rotationLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>{error(`items.${i}.rotation`) && <p className="packing-error">{error(`items.${i}.rotation`)}</p>}
                      {!finderMode && data.mode === "mixed" && data.items.length > 1 && <button className="packing-remove" type="button" aria-label={`Remove SKU ${i + 1}`} onClick={() => edit({ ...data, items: data.items.filter((_, j) => j !== i) })}><Trash2 size={15} aria-hidden="true" />Remove this SKU</button>}
                    </fieldset>
                  ))}

                  {finderMode ? (
                    <div className="hly-v2-box" translate="no">
                      <div className="hly-v2-grid" style={{ marginTop: 0 }}>
                        <label>
                          {isZh ? "每箱目标装入数量 (1–200)" : "Target units per carton (1–200)"}
                          <input type="number" min="1" max="200" step="1" value={targetUnitsPerCarton} onChange={e => setTargetUnitsPerCarton(e.target.value)} />
                        </label>
                        <label>
                          {isZh ? "瓦楞纸箱单壁厚度 (mm)" : "Corrugated wall (mm)"}
                          <input type="number" min="0" max="20" step="0.5" value={wallMm} onChange={e => setWallMm(e.target.value)} />
                        </label>
                      </div>
                      <div className="hly-v2-actions-row">
                        <button type="button" className="packing-calculate" style={{ marginTop: 0 }} onClick={runSizeFinder}>
                          {isZh ? "反推最优纸箱尺寸" : "Find Optimal Carton Sizes"} <ArrowRight size={17} aria-hidden="true" />
                        </button>
                      </div>
                      {recommendations.length > 0 && (
                        <div style={{ marginTop: 14, overflowX: "auto" }}>
                          <table className="hly-tier-table hly-tier-table-light">
                            <thead>
                              <tr>
                                <th>{isZh ? "排布 (L×W×H)" : "Grid"}</th>
                                <th>{isZh ? "建议外箱 (mm)" : "Outer mm"}</th>
                                <th>{isZh ? "欧标托盘/层" : "EUR/layer"}</th>
                                <th />
                              </tr>
                            </thead>
                            <tbody>
                              {recommendations.map((rec, idx) => (
                                <tr key={idx}>
                                  <td>{rec.grid.join("×")}</td>
                                  <td>{rec.outer.length}×{rec.outer.width}×{rec.outer.height}</td>
                                  <td>{rec.eurPerLayer} ({isZh ? "美标" : "US"} {rec.usPerLayer})</td>
                                  <td>
                                    <button type="button" className="hly-v2-btn is-primary" style={{ minHeight: 32, padding: "4px 10px" }} onClick={() => useRecommendedCarton(rec)}>
                                      {isZh ? "一键使用" : "Apply"}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {data.mode === "mixed" && data.items.length < 6 && <button className="packing-add" type="button" onClick={() => edit({ ...data, items: [...data.items, newPackingItem()] })}><Plus size={16} aria-hidden="true" />Add a SKU</button>}
                      {data.mode === "grid" && data.items.length > 1 && <p className="packing-help">Grid mode uses SKU 1. Your other rows remain available in mixed mode.</p>}
                      {data.mode === "grid" && <Field label="Order quantity (optional)" value={data.order} onChange={v => edit({ ...data, order: v })} error={error("order")} unit="units" step="1" />}
                      <label className="packing-text">Packing notes or review requirements<textarea rows={2} maxLength={1500} value={data.notes} onChange={e => edit({ ...data, notes: e.target.value })} /></label>
                      <ToolFileActions onExportJson={handleExportJson} onImportJson={handleImportJson} onExportCsv={plan ? handleExportCsv : null} languageCode={languageCode} />
                      {errors.length > 0 && <div className="packing-alert" role="alert"><strong>Check the planning basis</strong><ul>{errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul></div>}
                      <button className="packing-calculate" type="submit">Calculate carton plan <ArrowRight size={18} aria-hidden="true" /></button>
                    </>
                  )}
                </section>
              </form>

              <section className="packing-result" id="packing-result" aria-labelledby="packing-result-title">
                <p className="blend-eyebrow">ONE CARTON, IN VIEW</p>
                <h2 id="packing-result-title">{plan ? "Your preliminary arrangement." : "Start with the measured pack."}</h2>
                {plan ? (
                  <>
                    <p className={`packing-status ${plan.limit === null ? "geometry" : ""}`}>{plan.limit === null ? "Geometry only · gross limit not checked" : "Entered gross-weight limit checked"}</p>
                    <PackingScene languageCode={languageCode} plan={plan} />
                    <div className="packing-big-number"><strong data-testid="packing-count">{n(plan.packed)}</strong><span>{plan.mode === "grid" ? "units per planned carton" : "units included in this trial"}</span></div>
                    <dl className="packing-metrics">
                      <div><dt>Bounding-box space used</dt><dd>{plan.utilization > 0 && plan.utilization < .1 ? "<0.1%" : plan.utilization.toFixed(1) + "%"}</dd></div>
                      <div><dt>Planned carton gross</dt><dd data-testid="packing-gross">{kg(plan.gross)}</dd></div>
                      {plan.mode === "mixed" && <div><dt>Not included in this trial</dt><dd data-testid="packing-remaining">{n(plan.remaining)}</dd></div>}
                      {plan.mode === "grid" && <><div><dt>Estimated order cartons</dt><dd data-testid="packing-cartons">{plan.cartons === null ? "To confirm" : n(plan.cartons)}</dd></div><div><dt>Final carton units</dt><dd>{plan.finalCount === null ? "To confirm" : n(plan.finalCount)}</dd></div><div><dt>Shipment outside volume</dt><dd data-testid="packing-cbm">{plan.shipmentCbm === null ? "To confirm" : n(plan.shipmentCbm) + " m³"}</dd></div></>}
                    </dl>
                    <div className="packing-legend">{plan.items.map((r, i) => <div key={i}><span style={{ background: packingColors[i] }} aria-hidden="true" /><strong translate="no">{r.name}</strong><small>{n(r.packed)} included{r.remaining === null ? "" : ` · ${n(r.remaining)} not included`}</small></div>)}</div>
                    <p className="packing-help">{n(plan.aboveFloor)} above-floor units; load-bearing support is not validated. Physical fit, strength, distribution and handling need review.</p>
                    <div className="oem-actions">
                      <button type="button" onClick={copy}><Clipboard size={16} aria-hidden="true" />Copy plan</button>
                      <button type="button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print / save company PDF</button>
                      <button type="button" translate="no" onClick={handoffToContainer}>
                        {isZh ? "带入 3D 装柜计算器 →" : "Send Carton to Container Loading →"}
                      </button>
                    </div>
                    <label className="oem-brief-label">Your complete carton planning record<textarea readOnly value={report} rows={10} /></label>
                    <button type="button" className="oem-contact" onClick={() => onInquiry?.("Carton packing plan", report)}>Request Sample / Quote with This Calculation <ArrowRight size={16} aria-hidden="true" /></button>
                    <p className="packing-help">Save or copy your plan and add it to your message. Nothing has been submitted.</p>
                  </>
                ) : (
                  <div className="packing-empty"><Box size={72} strokeWidth={1} aria-hidden="true" /><p>Enter usable carton dimensions and the outside size of a fully packed unit.</p><ol><li>Choose allowed orientation and stacking.</li><li>Add weight inputs if you need a gross-limit check.</li><li>Calculate, inspect the view, then save your planning record.</li></ol><p>No dimensions, weights or package prices are assumed.</p></div>
                )}
                <p className="oem-status" role="status">{status}</p>
              </section>
            </div>

            <section className="packing-method"><p className="blend-eyebrow">THE CALCULATION BASIS</p><h2>A planning check before a physical packing trial.</h2><p>A regular-grid count multiplies the whole units that fit along each usable inside axis. The tool compares the orientations you allow, then applies any entered gross-weight limit after subtracting carton and packing-material tare. Order cartons round up to a whole carton, so the final carton can be partly filled.</p><p>A mixed trial uses a placement heuristic for the quantities you enter in one carton. It is not a maximum-capacity proof. Rectangular outer envelopes do not model jar nesting, pouch compression, dividers, stack strength, pallet stability or container loading. Check the actual filled packs and final gross weight before approving a packing specification.</p><p>Outside carton volume (m³) = outside L × W × H in mm ÷ 1,000,000,000. Shipment m³ multiplies this by the single-SKU order carton estimate. Missing outside dimensions remain unconfirmed.</p><a href="/tools/oem-product-configurator/">Prepare the OEM pack-size brief <ArrowRight size={16} aria-hidden="true" /></a></section>
            <section className="blend-faq"><p className="blend-eyebrow">USEFUL ANSWERS</p><h2>Before you pack.</h2>{cartonFaqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
            <p className="blend-source-note">Mixed trials use <a href="https://github.com/olragon/binpackingjs" target="_blank" rel="noreferrer">binpackingjs</a> under the <a href="/licenses/binpackingjs-MIT.txt">MIT license</a>. Entries stay in the page and clear on refresh.</p>
          </div>
          {plan && <CompanyToolDocument languageCode={languageCode} title="CARTON PLANNING WORKSHEET" category="PACKING REVIEW" text={report} figure={<PackingScene languageCode={languageCode} plan={plan} interactive={false} />} />}
        </div>,
        languageCode
      )}
      <ToolMobileStickyBar
        ready={Boolean(plan)}
        summaryText={plan ? `${n(plan.packed)} / ctn · ${plan.cartons ? n(plan.cartons) + " ctns" : kg(plan.gross)}` : ""}
        targetHref="#packing-result"
        onPrint={() => window.print()}
        onInquiry={() => onInquiry?.("Carton packing plan", report)}
        languageCode={languageCode}
      />
    </>
  );
}
