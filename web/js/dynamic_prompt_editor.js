import { app } from "../../../scripts/app.js";
import {
    loadTagDictionary,
    appendGroupTags,
    openDictionaryTagGroupPicker,
    collectDynamicPromptAutocompleteTags,
    openDictionaryTagPicker,
} from "./tag_manager_labels.js";

const POSITIVE_NODE = "AdvancedPositivePromptEncoder";
const NEGATIVE_NODE = "AdvancedNegativePromptEncoder";
const CONFIG_WIDGET = "sections_json";
const MIN_NODE_WIDTH = 350;
const BUTTON_SIZE = 25;

const style = document.createElement("style");
style.textContent = [
    ".tag-manager-dynamic-root{box-sizing:border-box;width:100%;height:auto;min-width:0;display:flex;flex-direction:column;gap:5px;padding:5px;border:1px solid var(--border-color,#555);border-radius:7px;background:var(--comfy-input-bg,#222);overflow:visible;font-family:Arial,sans-serif;}",
    ".tag-manager-dynamic-section{box-sizing:border-box;flex:0 0 auto;min-width:0;padding:5px;border:1px solid var(--border-color,#555);border-radius:5px;}",
    ".tag-manager-dynamic-toolbar{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;min-width:0;width:100%;cursor:grab;}",
    ".tag-manager-dynamic-toolbar:active{cursor:grabbing;}",
    ".tag-manager-dynamic-spacer{flex:1 1 auto;min-width:12px;height:25px;}",
    ".tag-manager-dynamic-controls{display:flex;align-items:center;gap:4px;flex:0 0 auto;}",
    ".tag-manager-dynamic-section-counter{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;min-width:14px;padding:0 2px;color:#fff;font-size:10px;font-weight:600;line-height:25px;white-space:nowrap;user-select:none;pointer-events:none;}",
    ".tag-manager-dynamic-label{box-sizing:border-box;flex:0 1 125px;width:125px;min-width:65px;max-width:180px;height:25px;padding:2px 4px;border:0;border-bottom:1px solid var(--border-color,#666);outline:none;background:transparent;color:var(--input-text,#ddd);font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
    ".tag-manager-dynamic-icon{box-sizing:border-box;flex:0 0 " + BUTTON_SIZE + "px;width:" + BUTTON_SIZE + "px;min-width:" + BUTTON_SIZE + "px;height:" + BUTTON_SIZE + "px;padding:0;border:1px solid var(--border-color,#666);border-radius:4px;background:var(--comfy-menu-bg,#303030);color:var(--input-text,#ddd);font-size:13px;line-height:1;cursor:pointer;}",
    ".tag-manager-dynamic-textarea{display:block;box-sizing:border-box;width:100%;min-width:0;min-height:26px;height:26px;margin-top:5px;padding:4px 6px;resize:none;overflow:hidden;border:1px solid var(--border-color,#666);border-radius:4px;outline:none;background:var(--comfy-input-bg,#181818);color:var(--input-text,#ddd);font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;}",
    ".tag-manager-dynamic-add-section{box-sizing:border-box;flex:0 0 auto;width:100%;min-height:28px;border:1px dashed var(--border-color,#666);border-radius:5px;background:transparent;color:var(--input-text,#bbb);font-size:11px;cursor:pointer;}",
    ".tag-manager-dynamic-collapsed{display:flex;align-items:center;gap:8px;min-height:27px;cursor:grab;}",
    ".tag-manager-dynamic-collapsed-label{flex:1 1 auto;text-align:center;}",
    ".tag-manager-dynamic-collapsed-controls{display:flex;align-items:center;gap:4px;flex:0 0 auto;}",
    ".tag-manager-dynamic-collapsed-label{max-width:65%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--input-text,#ddd);font-size:11px;font-weight:600;}",
    ".tag-manager-dynamic-tooltip{position:relative;}",
    ".tag-manager-dynamic-tooltip:hover:after{content:attr(data-tip);position:absolute;top:calc(100% + 5px);left:50%;transform:translateX(-50%);z-index:100005;padding:4px 7px;border:1px solid var(--border-color,#666);border-radius:4px;background:var(--comfy-menu-bg,#252525);color:var(--input-text,#eee);font-size:10px;font-weight:400;white-space:nowrap;pointer-events:none;}",
    ".tag-manager-dynamic-popup{position:fixed;z-index:100004;max-height:230px;overflow:auto;padding:3px;border:1px solid var(--border-color,#666);border-radius:5px;background:var(--comfy-menu-bg,#252525);box-shadow:0 4px 12px rgba(0,0,0,.5);}",
    ".tag-manager-dynamic-popup-item{display:block;width:100%;padding:5px 7px;border:0;border-radius:3px;text-align:left;background:transparent;color:var(--input-text,#eee);font-size:11px;cursor:pointer;}",
    ".tag-manager-dynamic-popup-item:hover{background:var(--comfy-input-bg,#444);}",
    ".tag-manager-dynamic-activation{flex-basis:34px!important;width:34px!important;min-width:34px!important;font-size:10px!important;font-weight:700;}",
    ".tag-manager-dynamic-delete-confirm{display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 8px;text-align:center;}",
    ".tag-manager-dynamic-delete-title{font-size:12px;font-weight:600;color:var(--input-text,#ddd);}",
    ".tag-manager-dynamic-delete-warning{font-size:11px;color:var(--descrip-text,#aaa);}",
    ".tag-manager-dynamic-delete-actions{display:flex;align-items:center;justify-content:center;gap:8px;}",
    ".tag-manager-dynamic-delete-button{min-width:62px;height:25px;padding:0 9px;border:1px solid var(--border-color,#666);border-radius:4px;background:var(--comfy-menu-bg,#303030);color:var(--input-text,#ddd);font-size:11px;cursor:pointer;}",
    ".tag-manager-dynamic-delete-cancel{color:var(--input-text,#ddd);}",
    ".tag-manager-dynamic-delete-confirm-button{color:#fff;background:#8b3333;border-color:#a84a4a;}",
    ".tag-manager-dynamic-active{color:#7ed69b!important;border-color:#427b55!important;}",
    ".tag-manager-dynamic-inactive{color:#ed7777!important;border-color:#8b4444!important;}",
    ".tag-manager-dynamic-quick{color:#f0c878!important;}",
    ".tag-manager-dynamic-brake{position:relative;font-weight:800;color:#ed7777!important;border-color:#8b4444!important;}",
    ".tag-manager-dynamic-brake.tag-manager-dynamic-brake-on{color:#7ed69b!important;border-color:#427b55!important;}",
    ".tag-manager-dynamic-brake:not(.tag-manager-dynamic-brake-on)::after{content:\"×\";position:absolute;right:1px;top:-3px;font-size:13px;line-height:13px;color:#ed7777;text-shadow:0 0 2px #111;pointer-events:none;}"
].join("\n");
document.head.appendChild(style);

function parseConfig(source, defaults, propertyConfig = null) {
    try {
        const stored = propertyConfig || source?.value || "";
        const data = JSON.parse(String(stored));
        if (data && Array.isArray(data.sections)) {
            return data.sections.map((raw, index) => normalizeSection(raw, index));
        }
    } catch (error) {
        console.warn("TAG MANAGER: Invalid saved section configuration; using defaults.", error);
    }
    return defaults.map((raw, index) => normalizeSection(raw, index));
}

function normalizeSection(raw, index) {
    const section = raw && typeof raw === "object" ? raw : {};
    return {
        id: String(section.id || ("section-" + (index + 1))),
        label: typeof section.label === "string" ? section.label : "Section " + (index + 1),
        defaultLabel: typeof section.defaultLabel === "string" ? section.defaultLabel : (typeof section.label === "string" ? section.label : "Section " + (index + 1)),
        description: typeof section.description === "string" ? section.description : "",
        text: typeof section.text === "string" ? section.text : "",
        enabled: section.enabled !== false,
        break_after: section.break_after === true,
        collapsed: section.collapsed === true,
    };
}

function createButton(text, tooltip, className) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.className = "tag-manager-dynamic-icon tag-manager-dynamic-tooltip" + (className ? " " + className : "");
    button.dataset.tip = tooltip;
    button.setAttribute("aria-label", tooltip);
    button.title = tooltip;
    return button;
}

function resizeTextarea(textarea) {
    textarea.style.height = "26px";
    textarea.style.height = Math.max(26, textarea.scrollHeight) + "px";
}

function estimateTokens(text) {
    const pieces = String(text || "").match(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
    return pieces.reduce((total, piece) => {
        if (/^[\p{L}\p{N}_]+$/u.test(piece)) return total + Math.max(1, Math.ceil(piece.length / 4));
        return total + 1;
    }, 0);
}

function connectedPromptText(node) {
    const inputIndex = node.inputs?.findIndex(item => item.name === "prompt") ?? -1;
    if (inputIndex < 0) return "";
    const input = node.inputs[inputIndex];
    if (input.link == null) return "";
    const upstream = node.getInputNode?.(inputIndex);
    const links = node.graph?.links;
    const link = links instanceof Map ? links.get(input.link) : links?.[input.link];
    const sourceNode = upstream || (link ? node.graph?.getNodeById?.(link.origin_id) : null);
    if (!sourceNode) return "";
    const widgets = sourceNode.widgets || [];
    for (const name of ["value", "text", "string", "prompt"]) {
        const widget = widgets.find(item => item.name === name && typeof item.value === "string");
        if (widget) return widget.value;
    }
    return widgets.find(item => typeof item.value === "string")?.value || "";
}

function promptSnapshot(node, sections) {
    return JSON.stringify({
        external: connectedPromptText(node),
        sections: sections.map((section, index) => ({
            index,
            id: section.id,
            label: section.label,
            enabled: section.enabled,
            break_after: section.break_after,
            text: section.text,
        })),
    });
}


function configureDynamicPromptNode(node, fitInitialSize) {
    const nodeType = node.comfyClass || node.type;
    if (nodeType !== POSITIVE_NODE && nodeType !== NEGATIVE_NODE) return;
    // The BREAK control adds 29px to the first-row controls; restore that width
    // so section labels retain their previous usable space.
    if ((node.size?.[0] || 0) < MIN_NODE_WIDTH) {
        node.setSize([MIN_NODE_WIDTH, node.size?.[1] || 120]);
    }
    if (!node.widgets || typeof node.addDOMWidget !== "function") return;
    if (node.__tagManagerDynamicEditor) return;

    const source = node.widgets.find(widget => widget.name === CONFIG_WIDGET);
    if (!source) {
        console.error("TAG MANAGER: Missing workflow configuration widget:", CONFIG_WIDGET);
        return;
    }

    let defaults = [];
    const widgetDefault = source.options?.default;
    if (Array.isArray(widgetDefault)) {
        defaults = widgetDefault;
    } else if (typeof widgetDefault === "string") {
        try {
            const parsedDefault = JSON.parse(widgetDefault);
            if (Array.isArray(parsedDefault?.sections)) {
                defaults = parsedDefault.sections;
            }
        } catch (error) {
            console.warn("TAG MANAGER: Could not parse default section configuration.", error);
        }
    }
    const initialData = parseConfig(source, defaults, node.properties?.tagManagerSections);
    if (nodeType === POSITIVE_NODE) {
        const quality = initialData.find(section => section.id === "image-quality");
        if (quality && quality.label === "Image Quality") {
            quality.label = "Main Quality Tags";
            quality.defaultLabel = "Main Quality Tags";
        }
        const subQualityDefault = defaults.find(section => section.id === "sub-quality-tags");
        if (subQualityDefault && !initialData.some(section => section.id === "sub-quality-tags")) {
            initialData.push(normalizeSection(subQualityDefault, initialData.length));
        }
    }
    if (node.properties?.tagManagerSections) {
        source.value = node.properties.tagManagerSections;
    }
    const state = {
        sections: initialData,
        histories: new Map(),
        root: null,
        confirmingDeleteId: null,
        groupWidget: null,
        render: null,
        save: null,
        totalTokenCount: 0,
        sectionTokenCounts: new Map(),
        exactTokenCounts: false,
    };
    node.__tagManagerDynamicEditor = state;

    // Keep the STRING widget type so LiteGraph serializes it for cloning/workflow saves.
    // It is hidden as a widget and does not create a socket.
    source.hidden = true;
    source.options = source.options || {};
    source.options.hidden = true;
    source.computeSize = () => [0, -4];
    for (const key of ["element", "inputEl"]) {
        const element = source[key];
        if (element?.style) element.style.display = "none";
    }

    const root = document.createElement("div");
    root.className = "tag-manager-dynamic-root";
    state.root = root;

    const promptType = nodeType === NEGATIVE_NODE ? "NegativePromptBuilder" : "WorldBuilder";

    function saveConfig() {
        const serialized = JSON.stringify({ version: 1, sections: state.sections });
        source.value = serialized;
        node.properties = node.properties || {};
        node.properties.tagManagerSections = serialized;
        state.exactTokenCounts = false;
        updateCounterDisplay();
        if (typeof source.callback === "function") {
            source.callback(source.value, app.canvas, node);
        }
        node.setDirtyCanvas(true, true);
    }
    state.save = saveConfig;

    function updateCounterDisplay() {
        if (!state.exactTokenCounts) {
            const activeText = state.sections.filter(section => section.enabled)
                .map(section => section.text).filter(Boolean).join(", ");
            state.totalTokenCount = estimateTokens(
                [connectedPromptText(node), activeText].filter(Boolean).join(", ")
            );
        }
        root.querySelectorAll(".tag-manager-dynamic-section-counter").forEach(counter => {
            const section = state.sections.find(item => item.id === counter.dataset.sectionId);
            if (!section) return;
            const exact = state.exactTokenCounts ? state.sectionTokenCounts.get(section.id) : undefined;
            counter.textContent = String(exact ?? estimateTokens(section.text));
        });
        node.setDirtyCanvas(true, true);
    }

    function historyFor(section) {
        if (!state.histories.has(section.id)) {
            state.histories.set(section.id, { undo: [section.text], redo: [] });
        }
        return state.histories.get(section.id);
    }

    function recordText(section, value) {
        const history = historyFor(section);
        if (history.undo[history.undo.length - 1] !== value) {
            history.undo.push(value);
            if (history.undo.length > 100) history.undo.shift();
            history.redo.length = 0;
        }
    }

    function applyHistory(section, textarea, direction) {
        const history = historyFor(section);
        if (direction === "undo" && history.undo.length > 1) {
            history.redo.push(history.undo.pop());
            section.text = history.undo[history.undo.length - 1];
        } else if (direction === "redo" && history.redo.length) {
            section.text = history.redo.pop();
            history.undo.push(section.text);
        } else {
            return;
        }
        textarea.value = section.text;
        resizeTextarea(textarea);
        saveConfig();
        scheduleFitNodeHeight();
    }

    function render() {
        root.replaceChildren();

        state.sections.forEach((section, index) => {
            const card = document.createElement("div");
            card.className = "tag-manager-dynamic-section";
            card.dataset.sectionId = section.id;
            card.draggable = false;

            card.addEventListener("dragover", event => {
                if (!event.dataTransfer.types.includes("text/tag-manager-section")) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
            });
            card.addEventListener("drop", event => {
                if (!event.dataTransfer.types.includes("text/tag-manager-section")) return;
                event.preventDefault();
                const draggedId = event.dataTransfer.getData("text/tag-manager-section");
                if (!draggedId || draggedId === section.id) return;
                const from = state.sections.findIndex(item => item.id === draggedId);
                const to = state.sections.findIndex(item => item.id === section.id);
                if (from < 0 || to < 0) return;
                const moved = state.sections.splice(from, 1)[0];
                state.sections.splice(to, 0, moved);
                saveConfig();
                render();
            });

            if (state.confirmingDeleteId === section.id) {
                const confirmation = document.createElement("div");
                confirmation.className = "tag-manager-dynamic-delete-confirm";

                const title = document.createElement("div");
                title.className = "tag-manager-dynamic-delete-title";
                title.textContent = 'Deleting section "' + (section.label || "Untitled section") + '"?';

                const warning = document.createElement("div");
                warning.className = "tag-manager-dynamic-delete-warning";
                warning.textContent = "This action cannot be undone";

                const actions = document.createElement("div");
                actions.className = "tag-manager-dynamic-delete-actions";

                const cancel = document.createElement("button");
                cancel.type = "button";
                cancel.className = "tag-manager-dynamic-delete-button tag-manager-dynamic-delete-cancel";
                cancel.textContent = "Cancel";
                cancel.addEventListener("click", () => {
                    state.confirmingDeleteId = null;
                    render();
                    scheduleFitNodeHeight();
                });

                const confirm = document.createElement("button");
                confirm.type = "button";
                confirm.className = "tag-manager-dynamic-delete-button tag-manager-dynamic-delete-confirm-button";
                confirm.textContent = "Delete";
                confirm.addEventListener("click", () => {
                    const deleteIndex = state.sections.findIndex(item => item.id === section.id);
                    if (deleteIndex >= 0) state.sections.splice(deleteIndex, 1);
                    state.histories.delete(section.id);
                    state.confirmingDeleteId = null;
                    saveConfig();
                    render();
                    scheduleFitNodeHeight();
                });

                actions.append(cancel, confirm);
                confirmation.append(title, warning, actions);
                card.appendChild(confirmation);
                root.appendChild(card);
                return;
            }

            if (section.collapsed) {
                const collapsed = document.createElement("div");
                collapsed.className = "tag-manager-dynamic-collapsed";
                collapsed.draggable = true;
                collapsed.addEventListener("dragstart", event => {
                    if (event.target.closest("button")) {
                        event.preventDefault();
                        return;
                    }
                    event.dataTransfer.setData("text/tag-manager-section", section.id);
                    event.dataTransfer.effectAllowed = "move";
                });

                const label = document.createElement("span");
                label.className = "tag-manager-dynamic-collapsed-label";
                label.textContent = section.label || "Section";

                const controls = document.createElement("div");
                controls.className = "tag-manager-dynamic-collapsed-controls";

                const sectionCounter = document.createElement("span");
                sectionCounter.className = "tag-manager-dynamic-section-counter";
                sectionCounter.dataset.sectionId = section.id;
                sectionCounter.textContent = String(state.exactTokenCounts
                    ? (state.sectionTokenCounts.get(section.id) ?? estimateTokens(section.text))
                    : estimateTokens(section.text));

                const eye = createButton("↓", "Expand section", "tag-manager-dynamic-inactive");
                eye.addEventListener("click", () => {
                    section.collapsed = false;
                    saveConfig();
                    render();
                });
                const activation = createButton(section.enabled ? "ON" : "OFF", section.enabled ? "Turn section off" : "Turn section on", (section.enabled ? "tag-manager-dynamic-active" : "tag-manager-dynamic-inactive") + " tag-manager-dynamic-activation");
                activation.addEventListener("click", () => {
                    section.enabled = !section.enabled;
                    saveConfig();
                    render();
                });

                const brake = createButton("B", section.break_after ? "BREAK : ON" : "BREAK : OFF", "tag-manager-dynamic-brake" + (section.break_after ? " tag-manager-dynamic-brake-on" : ""));
                brake.addEventListener("click", () => {
                    section.break_after = !section.break_after;
                    saveConfig();
                    render();
                });
                controls.append(sectionCounter, activation, eye, brake);
                collapsed.append(label, controls);
                card.appendChild(collapsed);
                root.appendChild(card);
                return;
            }

            const toolbar = document.createElement("div");
            toolbar.className = "tag-manager-dynamic-toolbar";
            toolbar.draggable = true;
            toolbar.addEventListener("dragstart", event => {
                if (event.target.closest("input, button, textarea")) {
                    event.preventDefault();
                    return;
                }
                event.dataTransfer.setData("text/tag-manager-section", section.id);
                event.dataTransfer.effectAllowed = "move";
            });

            const label = document.createElement("input");
            label.type = "text";
            label.className = "tag-manager-dynamic-label";
            label.value = section.label;
            label.title = "Edit section label";
            label.setAttribute("aria-label", "Section label");
            label.addEventListener("input", () => {
                section.label = label.value;
                if (section.label !== section.defaultLabel) section.description = "";
                saveConfig();
            });

            const spacer = document.createElement("div");
            spacer.className = "tag-manager-dynamic-spacer";
            spacer.title = "Drag here to reorder this section";

            const controls = document.createElement("div");
            controls.className = "tag-manager-dynamic-controls";

            const sectionCounter = document.createElement("span");
            sectionCounter.className = "tag-manager-dynamic-section-counter";
            sectionCounter.dataset.sectionId = section.id;
            sectionCounter.textContent = String(state.exactTokenCounts
                ? (state.sectionTokenCounts.get(section.id) ?? estimateTokens(section.text))
                : estimateTokens(section.text));

            const activation = createButton(section.enabled ? "ON" : "OFF", section.enabled ? "Turn section off" : "Turn section on", (section.enabled ? "tag-manager-dynamic-active" : "tag-manager-dynamic-inactive") + " tag-manager-dynamic-activation");
            activation.addEventListener("click", () => {
                section.enabled = !section.enabled;
                saveConfig();
                render();
            });

            const eye = createButton("↑", "Collapse section", "tag-manager-dynamic-active");
            eye.addEventListener("click", () => {
                section.collapsed = true;
                saveConfig();
                render();
            });

            const undo = createButton("↶", "Undo");
            undo.addEventListener("click", () => applyHistory(section, textarea, "undo"));
            const redo = createButton("↷", "Redo");
            redo.addEventListener("click", () => applyHistory(section, textarea, "redo"));
            const trash = createButton("🗑", "Delete section", "tag-manager-dynamic-inactive");

            const addTag = createButton("+", "Add Tag", "tag-manager-dynamic-quick");
            const addGroup = createButton("+G", "Pick Tag Group", "tag-manager-dynamic-quick");
            const brake = createButton("B", section.break_after ? "BREAK : ON" : "BREAK : OFF", "tag-manager-dynamic-brake" + (section.break_after ? " tag-manager-dynamic-brake-on" : ""));
            brake.addEventListener("click", () => {
                section.break_after = !section.break_after;
                saveConfig();
                render();
            });

            const textarea = document.createElement("textarea");
            textarea.className = "tag-manager-dynamic-textarea";
            textarea.value = section.text;
            textarea.placeholder = section.description && section.label === section.defaultLabel ? section.description : "";
            textarea.rows = 1;
            textarea.spellcheck = false;

            const sectionSource = {
                value: section.text,
                callback: () => {
                    section.text = textarea.value;
                    recordText(section, section.text);
                    saveConfig();
                    resizeTextarea(textarea);
                    scheduleFitNodeHeight();
                },
            };

            function insertTags(tags) {
                appendGroupTags(textarea, sectionSource, node, tags);
                closeSuggestions();
                resizeTextarea(textarea);
                scheduleFitNodeHeight();
            }

            let suggestionsPopup = null;
            let suggestionButtons = [];
            let selectedSuggestion = -1;
            let searchRequest = 0;

            function closeSuggestions() {
                if (suggestionsPopup) suggestionsPopup.remove();
                suggestionsPopup = null;
                suggestionButtons = [];
                selectedSuggestion = -1;
            }

            function currentTokenRange() {
                const value = textarea.value;
                const caret = textarea.selectionStart;
                let start = Math.max(value.lastIndexOf(",", caret - 1), value.lastIndexOf("\n", caret - 1)) + 1;
                let endComma = value.indexOf(",", caret);
                let endNewline = value.indexOf("\n", caret);
                let end = value.length;
                if (endComma !== -1) end = Math.min(end, endComma);
                if (endNewline !== -1) end = Math.min(end, endNewline);
                while (start < caret && /\s/.test(value[start])) start++;
                return { start, end, query: value.slice(start, caret).trim() };
            }

            function chooseSuggestion(item) {
                const range = currentTokenRange();
                if (!range.query) return;
                const value = textarea.value;
                const before = value.slice(0, range.start);
                const after = value.slice(range.end);
                let caretOffset = 0;
                let suffix = after;
                if (after.startsWith(",")) {
                    caretOffset = after.startsWith(", ") ? 2 : 1;
                } else if (after.startsWith("\n")) {
                    caretOffset = 1;
                } else if (!after && range.end === value.length) {
                    suffix = ", ";
                    caretOffset = 2;
                }
                textarea.value = before + item.text + suffix;
                const caret = before.length + item.text.length + caretOffset;
                textarea.focus();
                textarea.setSelectionRange(caret, caret);
                section.text = textarea.value;
                recordText(section, section.text);
                saveConfig();
                resizeTextarea(textarea);
                closeSuggestions();
                scheduleFitNodeHeight();
            }

            function setActiveSuggestion(index) {
                if (!suggestionButtons.length) return;
                selectedSuggestion = (index + suggestionButtons.length) % suggestionButtons.length;
                suggestionButtons.forEach((button, buttonIndex) => {
                    button.style.background = buttonIndex === selectedSuggestion
                        ? "var(--comfy-input-bg,#454545)"
                        : "transparent";
                });
                suggestionButtons[selectedSuggestion].scrollIntoView({ block: "nearest" });
            }

            async function updateSuggestions() {
                const range = currentTokenRange();
                const query = range.query;
                const request = ++searchRequest;
                if (!query) {
                    closeSuggestions();
                    return;
                }

                const dictionary = await loadTagDictionary();
                if (request !== searchRequest || !dictionary) return;
                const current = currentTokenRange();
                if (current.query !== query) return;

                const matches = collectDynamicPromptAutocompleteTags(dictionary, promptType, query);
                closeSuggestions();
                if (!matches.length) return;

                const rect = textarea.getBoundingClientRect();
                const popup = document.createElement("div");
                popup.className = "tag-manager-dynamic-popup";
                popup.style.left = Math.max(4, rect.left) + "px";
                popup.style.top = Math.min(window.innerHeight - 40, rect.bottom + 3) + "px";
                popup.style.width = Math.max(rect.width, 190) + "px";
                popup.style.maxWidth = "min(360px, calc(100vw - 8px))";

                suggestionButtons = matches.map((item, itemIndex) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "tag-manager-dynamic-popup-item";
                    button.textContent = item.text;
                    if (item.favorite) button.style.color = "#f0c878";
                    button.addEventListener("mouseenter", () => setActiveSuggestion(itemIndex));
                    button.addEventListener("mousedown", event => event.preventDefault());
                    button.addEventListener("click", () => chooseSuggestion(item));
                    popup.appendChild(button);
                    return button;
                });

                document.body.appendChild(popup);
                suggestionsPopup = popup;
            }

            textarea.addEventListener("input", () => {
                state.exactTokenCounts = false;
                section.text = textarea.value;
                recordText(section, section.text);
                resizeTextarea(textarea);
                saveConfig();
                updateCounterDisplay();
                scheduleFitNodeHeight();
                updateSuggestions();
            });

            textarea.addEventListener("keydown", event => {
                if (!suggestionsPopup) return;
                if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveSuggestion(selectedSuggestion + 1);
                } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveSuggestion(selectedSuggestion - 1);
                } else if (event.key === "Enter" && suggestionButtons.length) {
                    event.preventDefault();
                    const index = selectedSuggestion >= 0 ? selectedSuggestion : 0;
                    const item = { text: suggestionButtons[index].textContent };
                    chooseSuggestion(item);
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    closeSuggestions();
                }
            });

            textarea.addEventListener("click", () => {
                if (textarea.value.trim()) updateSuggestions();
            });
            textarea.addEventListener("blur", () => {
                window.setTimeout(() => {
                    if (suggestionsPopup && !suggestionsPopup.matches(":hover")) closeSuggestions();
                }, 120);
            });

            trash.addEventListener("click", () => {
                closeSuggestions();
                state.confirmingDeleteId = section.id;
                render();
                scheduleFitNodeHeight();
            });

            addTag.addEventListener("click", () => {
                closeSuggestions();
                openDictionaryTagPicker(promptType, textarea, sectionSource, node);
            });

            addGroup.addEventListener("click", () => {
                closeSuggestions();
                openDictionaryTagGroupPicker(promptType, textarea, sectionSource, node);
            });

            controls.append(sectionCounter, activation, eye, undo, redo, trash, addTag, addGroup, brake);
            toolbar.append(label, spacer, controls);
            card.append(toolbar, textarea);
            root.appendChild(card);
            resizeTextarea(textarea);
            historyFor(section);
        });

        const addSection = document.createElement("button");
        addSection.type = "button";
        addSection.className = "tag-manager-dynamic-add-section";
        addSection.textContent = "+ Add Section";
        addSection.addEventListener("click", () => {
            const id = "section-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
            state.sections.push({
                id,
                label: "New Section",
                defaultLabel: "",
                description: "",
                text: "",
                enabled: true,
                collapsed: false,
            });
            saveConfig();
            render();
            scheduleFitNodeHeight();
        });
        root.appendChild(addSection);
        updateCounterDisplay();
        scheduleFitNodeHeight();
    }

    state.render = render;

    let domWidget = null;
    let fitFrame = 0;

    function fitNodeHeight() {
        if (!domWidget) return;
        const contentHeight = Math.ceil(root.scrollHeight);
        const top = Number(domWidget.y || 0);
        const desiredHeight = Math.max(90, top + contentHeight + 14);
        if (Math.abs((node.size[1] || 0) - desiredHeight) > 2) {
            node.setSize([node.size[0], desiredHeight]);
        }
        node.setDirtyCanvas(true, true);
    }

    function scheduleFitNodeHeight() {
        if (fitFrame) window.cancelAnimationFrame(fitFrame);
        fitFrame = window.requestAnimationFrame(() => {
            fitFrame = 0;
            fitNodeHeight();
        });
    }

    domWidget = node.addDOMWidget("tag_manager_dynamic_editor", "custom", root, {
        serialize: false,
        hideOnZoom: false,
        hideInPanel: true,
        getMinHeight: () => 80,
        getHeight: () => Math.max(80, root.scrollHeight + 8),
        afterResize: () => {
            root.style.width = "100%";
            root.style.height = "auto";
            root.style.minWidth = "0";
            root.querySelectorAll("textarea.tag-manager-dynamic-textarea").forEach(resizeTextarea);
            scheduleFitNodeHeight();
            node.setDirtyCanvas(true, true);
        },
    });
    state.groupWidget = domWidget;
    domWidget.computeLayoutSize = () => ({ minHeight: 80, minWidth: MIN_NODE_WIDTH });

    if (fitInitialSize) {
        node.setSize([
            Math.max(node.size[0] || 0, MIN_NODE_WIDTH),
            node.size[1] || 120
        ]);
    }
    render();

    // Draw a fixed-size total counter in the socket row between CLIP and CONDITIONING.
    const previousOnDrawForeground = node.onDrawForeground;
    node.onDrawForeground = function (ctx, ...args) {
        if (typeof previousOnDrawForeground === "function") previousOnDrawForeground.call(this, ctx, ...args);
        if (state.exactTokenCounts && state.executedInputSnapshot !== promptSnapshot(this, state.sections)) {
            state.exactTokenCounts = false;
            state.root?.querySelectorAll(".tag-manager-dynamic-section-counter").forEach(counter => {
                const section = state.sections.find(item => item.id === counter.dataset.sectionId);
                if (section) counter.textContent = String(estimateTokens(section.text));
            });
        }
        if (!state.exactTokenCounts) {
            const activeText = state.sections.filter(section => section.enabled)
                .map(section => section.text).filter(Boolean).join(", ");
            state.totalTokenCount = estimateTokens(
                [connectedPromptText(this), activeText].filter(Boolean).join(", ")
            );
        }
        const count = Number(state.totalTokenCount) || 0;
        const width = 116, height = 20;
        const x = ((this.size?.[0] || MIN_NODE_WIDTH) - width) / 2;
        const y = 31;
        const color = count >= 75 ? "#ef7777" : count >= 51 ? "#f0c878" : count >= 1 ? "#7ed69b" : "#ffffff";
        ctx.save();
        ctx.fillStyle = "rgba(25,25,25,0.96)";
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.fillRect(x, y, width, height);
        ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
        ctx.fillStyle = color;
        ctx.font = "bold 10px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(count) + " Total Token", x + width / 2, y + height / 2 + 0.5);
        ctx.restore();
    };

    // Store the exact section configuration in node properties as a clone-safe copy.
    const previousOnSerialize = node.onSerialize;
    node.onSerialize = function (info) {
        state.save?.();
        if (typeof previousOnSerialize === "function") previousOnSerialize.call(this, info);

        // Write both copies directly into LiteGraph's serialization payload.
        const serialized = JSON.stringify({ version: 1, sections: state.sections });
        source.value = serialized;
        info.properties = info.properties || {};
        info.properties.tagManagerSections = serialized;
        const widgetIndex = this.widgets?.indexOf(source) ?? -1;
        if (widgetIndex >= 0) {
            if (!Array.isArray(info.widgets_values)) info.widgets_values = [];
            info.widgets_values[widgetIndex] = serialized;
        }
    };

    const previousOnConfigure = node.onConfigure;
    node.onConfigure = function (info) {
        if (typeof previousOnConfigure === "function") previousOnConfigure.call(this, info);

        // Restore the complete hidden widget snapshot when LiteGraph clones/configures a node.
        const propertyValue = info?.properties?.tagManagerSections;
        const widgetIndex = this.widgets?.findIndex(widget => widget.name === CONFIG_WIDGET) ?? -1;
        const widgetValue = widgetIndex >= 0 ? info?.widgets_values?.[widgetIndex] : null;
        const restored = typeof propertyValue === "string"
            ? propertyValue
            : (typeof widgetValue === "string" ? widgetValue : null);
        if (restored !== null) {
            source.value = restored;
            this.properties = this.properties || {};
            this.properties.tagManagerSections = restored;
        }

        requestAnimationFrame(() => refreshDynamicEditor(this));
    };

    // LiteGraph's clipboard clone path can configure a fresh node before the
    // custom editor has restored its hidden widget. Copy the live section state
    // onto the returned clone explicitly, before the clipboard serializes it.
    const previousClone = node.clone;
    if (typeof previousClone === "function") {
        node.clone = function (...args) {
            const cloned = previousClone.apply(this, args);
            if (!cloned) return cloned;

            const serialized = JSON.stringify({ version: 1, sections: state.sections });
            cloned.properties = cloned.properties || {};
            cloned.properties.tagManagerSections = serialized;

            const clonedSource = cloned.widgets?.find(widget => widget.name === CONFIG_WIDGET);
            if (clonedSource) clonedSource.value = serialized;

            // ComfyUI's clipboard path serializes the temporary clone a second
            // time after clone() returns. Explicitly preserve our editor payload
            // in that second output so detached-clone state cannot drop it.
            const clonedSerialize = cloned.serialize;
            if (typeof clonedSerialize === "function" && !cloned.__tagManagerCloneSerializeWrapped) {
                cloned.serialize = function (...serializeArgs) {
                    const data = clonedSerialize.apply(this, serializeArgs);
                    if (!data || typeof data !== "object") return data;

                    const currentState = this.__tagManagerDynamicEditor;
                    const currentSource = this.widgets?.find(widget => widget.name === CONFIG_WIDGET);
                    const currentSerialized = currentState
                        ? JSON.stringify({ version: 1, sections: currentState.sections })
                        : (typeof currentSource?.value === "string"
                            ? currentSource.value
                            : (this.properties?.tagManagerSections || serialized));

                    data.properties = {
                        ...(data.properties || {}),
                        tagManagerSections: currentSerialized,
                    };

                    if (Array.isArray(data.widgets_values) && Array.isArray(this.widgets)) {
                        const sourceIndex = this.widgets.findIndex(widget =>
                            widget.name === CONFIG_WIDGET && widget.serialize !== false
                        );
                        if (sourceIndex >= 0) {
                            const serializedIndex = this.widgets
                                .slice(0, sourceIndex)
                                .filter(widget => widget.serialize !== false).length;
                            data.widgets_values[serializedIndex] = currentSerialized;
                        }
                    }

                    if (data.widgets_values_named && typeof data.widgets_values_named === "object") {
                        data.widgets_values_named[CONFIG_WIDGET] = currentSerialized;
                    }
                    return data;
                };
                cloned.__tagManagerCloneSerializeWrapped = true;
            }

            const clonedState = cloned.__tagManagerDynamicEditor;
            if (clonedState) {
                clonedState.sections = parseConfig(clonedSource || { value: serialized }, clonedState.sections, serialized);
                clonedState.histories.clear();
                clonedState.render?.();
            }
            return cloned;
        };
    }

    const previousOnExecuted = node.onExecuted;
    node.onExecuted = function (message) {
        if (typeof previousOnExecuted === "function") previousOnExecuted.call(this, message);
        const editor = this.__tagManagerDynamicEditor;
        if (!editor || !message) return;
        const total = message.total_token_count;
        if (!Array.isArray(total) || !total.length) return;
        editor.totalTokenCount = Number(total[0]) || 0;
        editor.executedInputSnapshot = promptSnapshot(this, editor.sections);
        editor.sectionTokenCounts.clear();
        try {
            const rawCounts = message.section_token_counts?.[0];
            const counts = typeof rawCounts === "string" ? JSON.parse(rawCounts) : rawCounts;
            if (Array.isArray(counts)) {
                counts.forEach(item => editor.sectionTokenCounts.set(String(item.id), Number(item.count) || 0));
            }
            editor.exactTokenCounts = true;
            editor.root?.querySelectorAll(".tag-manager-dynamic-section-counter").forEach(counter => {
                const value = editor.sectionTokenCounts.get(counter.dataset.sectionId);
                if (value !== undefined) counter.textContent = String(value);
            });
            this.setDirtyCanvas(true, true);
        } catch (error) {
            console.warn("[TAG_MANAGER] Could not apply tokenizer counts:", error);
        }
    };

    node.setDirtyCanvas(true, true);
}

function refreshDynamicEditor(node) {
    const state = node.__tagManagerDynamicEditor;
    const source = node.widgets?.find(widget => widget.name === CONFIG_WIDGET);
    if (!state || !source) return;
    const propertyConfig = node.properties?.tagManagerSections;
    const previousSections = state.sections;
    state.sections = parseConfig(source, state.sections, propertyConfig);
    const nodeType = node.comfyClass || node.type;
    if (nodeType === POSITIVE_NODE) {
        const quality = state.sections.find(section => section.id === "image-quality");
        if (quality && quality.label === "Image Quality") {
            quality.label = "Main Quality Tags";
            quality.defaultLabel = "Main Quality Tags";
        }
        const subQualityDefault = previousSections.find(section => section.id === "sub-quality-tags");
        if (subQualityDefault && !state.sections.some(section => section.id === "sub-quality-tags")) {
            state.sections.push(normalizeSection(subQualityDefault, state.sections.length));
        }
    }
    if (propertyConfig) source.value = propertyConfig;
    state.histories.clear();
    state.exactTokenCounts = false;
    state.render?.();
}

app.registerExtension({
    name: "TAG_MANAGER.DynamicPromptEditor",
    nodeCreated(node) {
        configureDynamicPromptNode(node, true);
    },
    loadedGraphNode(node) {
        configureDynamicPromptNode(node, false);
        refreshDynamicEditor(node);
    },
});

console.log("[TAG_MANAGER] Dynamic prompt editor extension loaded.");
