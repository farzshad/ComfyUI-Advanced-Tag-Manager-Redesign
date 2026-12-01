
import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";

let tagDictionaryPromise = null;

export function invalidateTagDictionaryCache() {
    tagDictionaryPromise = null;
}

// Keep legacy Tag Group data in the same folder structure wherever it is read.
// This migration is performed in memory; normal dictionary saving persists it.
export function migrateTagGroupCategories(data) {
    if (!data || !Array.isArray(data.prompt_types)) return data;

    const migrate = list => (list || []).forEach(category => {
        category.categories = Array.isArray(category.categories) ? category.categories : [];
        category.tag_groups = Array.isArray(category.tag_groups) ? category.tag_groups : [];

        if (!category.categories.length && category.tag_groups.length) {
            const groups = category.tag_groups;
            if (groups.length === 1) {
                category.name = groups[0].name || category.name;
                groups[0].name = category.name;
            } else {
                category.categories = groups.map(group => ({
                    name: group.name || "Tag Group",
                    tag_groups: [{ ...group, name: group.name || "Tag Group" }],
                    categories: [],
                }));
                category.tag_groups = [];
            }
        }
        migrate(category.categories);
    });

    data.prompt_types.forEach(type => migrate(type.tag_group_categories || []));
    return data;
}

export function loadTagDictionary() {
    if (!tagDictionaryPromise) {
        tagDictionaryPromise = api.fetchApi("/tag_manager/dictionary")
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then(data => {
                if (!data || !Array.isArray(data.prompt_types)) {
                    throw new Error("Invalid tag dictionary.");
                }
                return migrateTagGroupCategories(data);
            })
            .catch(error => {
                console.warn("TAG MANAGER: Could not load tag groups.", error);
                tagDictionaryPromise = null;
                return null;
            });
    }
    return tagDictionaryPromise;
}

export function collectPromptTagGroups(promptType) {
    const entries = [];
    const groupCategories = promptType?.tag_group_categories;

    if (Array.isArray(groupCategories)) {
        function walk(categories, path = []) {
            (categories || []).forEach(category => {
                const nextPath = [...path, category.name];
                const children = category.categories || [];
                if (children.length > 0) {
                    walk(children, nextPath);
                } else {
                    const trail = nextPath.join(" › ");
                    (category.tag_groups || []).forEach(group => {
                        entries.push({ group, category, path: nextPath, trail });
                    });
                }
            });
        }
        walk(groupCategories);
        return entries;
    }

    (promptType?.tag_groups || []).forEach(group => {
        entries.push({ group, category: null, path: [], trail: "" });
    });
    return entries;
}

export function collectGroupTagTexts(group, promptType) {
    const wanted = new Set(group?.tag_ids || []);
    const found = new Map();

    function walk(categories) {
        (categories || []).forEach(category => {
            (category.tags || []).forEach(tag => {
                if (tag?.id && wanted.has(tag.id)) {
                    found.set(tag.id, String(tag.text || "").trim());
                }
            });
            walk(category.categories || []);
        });
    }

    walk(promptType?.categories || []);
    return (group?.tag_ids || [])
        .map(id => found.get(id))
        .filter(Boolean);
}

export function appendGroupTags(textarea, source, node, texts) {
    const values = [];
    const seen = new Set();

    String(textarea.value || "")
        .split(/[,\r\n]+/)
        .forEach(part => {
            const value = part.replace(/\s+/g, " ").trim();
            const key = value;
            if (value && !seen.has(key)) {
                seen.add(key);
                values.push(value);
            }
        });

    texts.forEach(part => {
        const value = String(part || "").replace(/\s+/g, " ").trim();
        const key = value;
        if (value && !seen.has(key)) {
            seen.add(key);
            values.push(value);
        }
    });

    textarea.value = values.length ? values.join(", ") + ", " : "";
    source.value = textarea.value;

    if (typeof source.callback === "function") {
        source.callback(textarea.value, app.canvas, node);
    }

    node.setDirtyCanvas(true, true);
}

// Autocomplete for the Positive/Negative CLIP prompt nodes.
export function collectDynamicPromptAutocompleteTags(dictionary, nodeType, query) {
    const expectedPromptType = nodeType === "NegativePromptBuilder"
        ? "Negative Prompts"
        : "Positive Prompts";
    const promptType = (dictionary?.prompt_types || [])
        .find(item => item.name === expectedPromptType);
    const prefix = String(query || "").trim().toLocaleLowerCase();
    if (!promptType || !prefix) return [];

    const ignoredLaterWords = new Set(["of","a","an","the","in","on","at","by","for","from","to","with","as","and","but","or","nor","so","yet","if","than","that","though","while","i","me","my","we","us","our","you","your","he","him","his","she","her","it","its","they","them","their","this","these","those","some","any","no","each","every","is","am","are","was","were","be","been","being","do","does","did","have","has","had","can","could","will","would","shall","should","may","might","must","about"]);
    const matches = [];

    function walk(categories) {
        (categories || []).forEach(category => {
            if (category?.is_favorites !== true) {
                (category.tags || []).forEach(tag => {
                    const text = String(tag?.text || "").trim();
                    if (!text) return;

                    // Danbooru compound tags use underscores; user-entered spaces
                    // are treated the same way. Match only at word beginnings.
                    const words = text.toLocaleLowerCase().split(/[\s_]+/).filter(Boolean);
                    if (!words.length) return;

                    const favorite = tag.favorite === true;
                    let priority = -1;

                    if (words[0].startsWith(prefix)) {
                        priority = favorite ? 0 : 1;
                    } else {
                        const laterMatch = words.slice(1).some(word =>
                            !ignoredLaterWords.has(word) && word.startsWith(prefix)
                        );
                        if (laterMatch) priority = favorite ? 2 : 3;
                    }

                    if (priority >= 0) matches.push({ text, favorite, priority });
                });
                walk(category.categories || []);
            }
        });
    }
    walk(promptType.categories || []);

    matches.sort((a, b) =>
        a.priority - b.priority ||
        a.text.localeCompare(b.text, undefined, { sensitivity: "base" })
    );

    const seen = new Set();
    return matches.filter(item => {
        const key = item.text;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, 12).map(({ text, favorite }) => ({ text, favorite }));
}

export function openDictionaryTagGroupPicker(nodeType, textarea, source, node) {
    const expectedPromptType = nodeType === "NegativePromptBuilder" ? "Negative Prompts" : "Positive Prompts";
    api.fetchApi("/tag_manager/dictionary").then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }).then(dictionary => {
        tagDictionaryPromise = Promise.resolve(migrateTagGroupCategories(dictionary));
        const promptType = (dictionary.prompt_types || []).find(item => item.name === expectedPromptType);
        if (!promptType) throw new Error(`Missing ${expectedPromptType} library.`);

        const overlay = document.createElement("div");
        Object.assign(overlay.style, { position:"fixed", inset:"0", zIndex:"100001", display:"flex", alignItems:"center", justifyContent:"center", padding:"18px", boxSizing:"border-box", background:"rgba(0,0,0,.68)" });
        const modal = document.createElement("div");
        Object.assign(modal.style, { display:"grid", gridTemplateRows:"auto minmax(260px,1fr) auto", gap:"10px", width:"min(900px,96vw)", maxWidth:"96vw", maxHeight:"86vh", minHeight:"360px", padding:"14px", boxSizing:"border-box", color:"var(--input-text,#ddd)", background:"var(--comfy-menu-bg,#252525)", border:"1px solid var(--border-color,#666)", borderRadius:"9px", boxShadow:"0 12px 40px rgba(0,0,0,.65)", fontFamily:"Arial,sans-serif", fontSize:"12px" });
        const button = (label, title="") => {
            const el = document.createElement("button");
            el.type = "button";
            el.textContent = label;
            el.title = title;
            Object.assign(el.style, { color:"var(--input-text,#ddd)", background:"var(--comfy-input-bg,#181818)", border:"1px solid var(--border-color,#666)", borderRadius:"4px", padding:"5px 9px", cursor:"pointer", fontSize:"12px" });
            return el;
        };

        const header = document.createElement("div");
        Object.assign(header.style, { display:"flex", alignItems:"center", justifyContent:"space-between", gap:"12px" });
        const heading = document.createElement("div");
        Object.assign(heading.style, { display:"flex", flexDirection:"column", gap:"3px" });
        const title = document.createElement("strong");
        title.textContent = "DICTIONARY TAG GROUP PICKER";
        title.style.fontSize = "14px";
        const side = document.createElement("span");
        side.textContent = expectedPromptType;
        side.style.color = "var(--descrip-text,#aaa)";
        side.style.fontSize = "11px";
        heading.append(title, side);
        const closeButton = button("×", "Close picker");
        closeButton.style.fontSize = "18px";
        header.append(heading, closeButton);

        const main = document.createElement("div");
        Object.assign(main.style, { display:"grid", gridTemplateColumns:"minmax(190px,32%) minmax(0,1fr)", gap:"10px", minHeight:"0", overflow:"hidden" });
        const folders = document.createElement("div");
        Object.assign(folders.style, { minWidth:"0", minHeight:"0", overflow:"auto", padding:"7px", background:"var(--comfy-input-bg,#1b1b1b)", border:"1px solid var(--border-color,#555)", borderRadius:"5px" });
        const detail = document.createElement("div");
        Object.assign(detail.style, { display:"grid", gridTemplateRows:"minmax(0,1fr) auto", gap:"9px", minWidth:"0", minHeight:"0" });
        const tagsPanel = document.createElement("div");
        Object.assign(tagsPanel.style, { display:"flex", flexWrap:"wrap", alignContent:"flex-start", gap:"6px", minWidth:"0", minHeight:"0", overflow:"auto", padding:"9px", background:"var(--comfy-input-bg,#1b1b1b)", border:"1px solid var(--border-color,#555)", borderRadius:"5px" });
        const descriptionPanel = document.createElement("div");
        Object.assign(descriptionPanel.style, { minHeight:"66px", maxHeight:"120px", overflow:"auto", padding:"9px", whiteSpace:"pre-wrap", overflowWrap:"anywhere", background:"var(--comfy-input-bg,#1b1b1b)", border:"1px solid var(--border-color,#555)", borderRadius:"5px", color:"var(--descrip-text,#bbb)" });
        detail.append(tagsPanel, descriptionPanel);
        main.append(folders, detail);

        const footer = document.createElement("div");
        Object.assign(footer.style, { display:"flex", alignItems:"center", justifyContent:"space-between", gap:"10px" });
        const count = document.createElement("span");
        count.textContent = "Selected: 0 tags";
        count.style.color = "var(--descrip-text,#aaa)";
        const actions = document.createElement("div");
        Object.assign(actions.style, { display:"flex", gap:"7px" });
        const cancel = button("Cancel");
        const add = button("Add Selected");
        const addAll = button("Add All");
        add.disabled = true;
        add.style.opacity = ".45";
        addAll.disabled = true;
        addAll.style.opacity = ".45";
        actions.append(cancel, add, addAll);
        footer.append(count, actions);
        modal.append(header, main, footer);
        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        const expanded = new Set();
        const selected = new Map();
        let activeFolder = null;
        let closed = false;

        function closePicker() {
            if (closed) return;
            closed = true;
            document.removeEventListener("keydown", onKeyDown, true);
            overlay.remove();
        }
        function onKeyDown(event) {
            if (event.key === "Escape") {
                event.preventDefault();
                closePicker();
            }
        }
        document.addEventListener("keydown", onKeyDown, true);
        closeButton.addEventListener("click", closePicker);
        cancel.addEventListener("click", closePicker);
        overlay.addEventListener("mousedown", event => {
            if (event.target === overlay) closePicker();
        });

        function findTagTexts(group) {
            const wanted = new Set(group?.tag_ids || []);
            const found = new Map();
            function walk(categories) {
                (categories || []).forEach(category => {
                    (category.tags || []).forEach(tag => {
                        if (tag?.id && wanted.has(tag.id)) found.set(tag.id, String(tag.text || "").trim());
                    });
                    walk(category.categories || []);
                });
            }
            walk(promptType.categories || []);
            return (group?.tag_ids || []).map(id => found.get(id)).filter(Boolean);
        }
        function folderGroups(folder) {
            return Array.isArray(folder?.tag_groups) ? folder.tag_groups : [];
        }
        function folderTags(folder) {
            const values = [];
            const seen = new Set();
            folderGroups(folder).forEach(group => findTagTexts(group).forEach(text => {
                const key = text;
                if (text && !seen.has(key)) {
                    seen.add(key);
                    values.push(text);
                }
            }));
            return values;
        }
        function renderDetails() {
            tagsPanel.replaceChildren();
            descriptionPanel.textContent = "";
            if (!activeFolder) {
                tagsPanel.textContent = "Select a folder to view its tags.";
                descriptionPanel.textContent = "Folder description";
            } else {
                const groups = folderGroups(activeFolder);
                const values = folderTags(activeFolder);
                if (!values.length) {
                    const empty = document.createElement("span");
                    empty.textContent = "This folder has no tag chips.";
                    empty.style.color = "var(--descrip-text,#999)";
                    tagsPanel.appendChild(empty);
                }
                values.forEach(text => {
                    const key = text;
                    const chip = button(text, selected.has(key) ? "Remove from selection" : "Select tag");
                    Object.assign(chip.style, { borderRadius:"15px", padding:"6px 10px", background:selected.has(key) ? "var(--input-text,#ddd)" : "var(--comfy-menu-bg,#303030)", color:selected.has(key) ? "var(--comfy-menu-bg,#222)" : "var(--input-text,#ddd)", overflowWrap:"anywhere", whiteSpace:"normal" });
                    chip.addEventListener("click", () => {
                        if (selected.has(key)) selected.delete(key);
                        else selected.set(key, text);
                        renderDetails();
                    });
                    tagsPanel.appendChild(chip);
                });
                const descriptions = groups.map(group => String(group.description || "").trim()).filter(Boolean);
                descriptionPanel.textContent = descriptions.length ? descriptions.join("\n\n") : "No description for this folder.";
            }
            count.textContent = `Selected: ${selected.size} ${selected.size === 1 ? "tag" : "tags"}`;
            add.disabled = selected.size === 0;
            add.style.opacity = selected.size ? "1" : ".45";
            add.style.cursor = selected.size ? "pointer" : "not-allowed";

            const folderTagCount = activeFolder ? folderTags(activeFolder).length : 0;
            addAll.disabled = folderTagCount === 0;
            addAll.style.opacity = folderTagCount ? "1" : ".45";
            addAll.style.cursor = folderTagCount ? "pointer" : "not-allowed";
        }
        function renderFolders() {
            folders.replaceChildren();
            const roots = promptType.tag_group_categories || [];
            function addFolderRow(folder, depth, path) {
                const children = folder.categories || [];
                const row = document.createElement("div");
                Object.assign(row.style, { display:"flex", alignItems:"center", gap:"4px", padding:"2px 1px", paddingLeft:`${depth * 13 + 1}px` });
                const disclosure = button(children.length ? (expanded.has(path) ? "▾" : "▸") : "·");
                Object.assign(disclosure.style, { width:"18px", minWidth:"18px", padding:"1px", border:"0", background:"transparent", fontSize:"13px" });
                disclosure.disabled = !children.length;
                disclosure.addEventListener("click", () => {
                    if (expanded.has(path)) expanded.delete(path);
                    else expanded.add(path);
                    renderFolders();
                });
                const select = button(folder.name || "Folder");
                Object.assign(select.style, { flex:"1", minWidth:"0", textAlign:"left", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", borderColor:activeFolder === folder ? "var(--fg-color,#aaa)" : "transparent", background:activeFolder === folder ? "var(--comfy-input-bg,#383838)" : "transparent" });
                select.addEventListener("click", () => {
                    activeFolder = folder;
                    renderFolders();
                    renderDetails();
                });
                row.append(disclosure, select);
                folders.appendChild(row);
                if (expanded.has(path)) children.forEach((child, index) => addFolderRow(child, depth + 1, `${path}/${index}`));
            }
            roots.forEach((folder, index) => addFolderRow(folder, 0, String(index)));
            if (!roots.length) {
                const empty = document.createElement("div");
                empty.textContent = "No Tag Group folders found.";
                empty.style.color = "var(--descrip-text,#999)";
                folders.appendChild(empty);
            }
        }

        renderFolders();
        renderDetails();
        add.addEventListener("click", () => {
            if (!selected.size) return;
            appendGroupTags(textarea, source, node, [...selected.values()]);
            closePicker();
        });
        addAll.addEventListener("click", () => {
            const values = activeFolder ? folderTags(activeFolder) : [];
            if (!values.length) return;
            appendGroupTags(textarea, source, node, values);
            closePicker();
        });
    }).catch(error => console.warn("TAG MANAGER: Could not open Dictionary Tag Group Picker.", error));
}

export function openDictionaryTagPicker(nodeType, textarea, source, node) {
    const expectedPromptType = nodeType === "NegativePromptBuilder" ? "Negative Prompts" : "Positive Prompts";
    api.fetchApi("/tag_manager/dictionary").then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
    }).then(dictionary => {
        tagDictionaryPromise = Promise.resolve(migrateTagGroupCategories(dictionary));
        const promptType = (dictionary.prompt_types || []).find(item => item.name === expectedPromptType);
        if (!promptType) throw new Error(`Missing ${expectedPromptType} library.`);

        const allTags = [];
        function walk(categories, path = []) {
            (categories || []).forEach(category => {
                if (category?.is_favorites) return;
                const nextPath = [...path, category.name];
                (category.tags || []).forEach(tag => {
                    const text = String(tag?.text || "").trim();
                    if (text) allTags.push({ id: tag.id, text, favorite: tag.favorite === true, path: nextPath });
                });
                walk(category.categories || [], nextPath);
            });
        }
        walk(promptType.categories || []);

        const overlay = document.createElement("div");
        Object.assign(overlay.style, { position:"fixed", inset:"0", zIndex:"100001", display:"flex", alignItems:"center", justifyContent:"center", padding:"18px", boxSizing:"border-box", background:"rgba(0,0,0,.68)" });
        const modal = document.createElement("div");
        Object.assign(modal.style, { display:"grid", gridTemplateRows:"auto auto minmax(220px,1fr) auto auto", gap:"10px", width:"min(900px,96vw)", maxWidth:"96vw", maxHeight:"88vh", padding:"14px", boxSizing:"border-box", color:"var(--input-text,#ddd)", background:"var(--comfy-menu-bg,#252525)", border:"1px solid var(--border-color,#666)", borderRadius:"9px", boxShadow:"0 12px 40px rgba(0,0,0,.65)", fontFamily:"Arial,sans-serif", fontSize:"12px" });
        const button = (label, title="") => {
            const el = document.createElement("button");
            el.type = "button"; el.textContent = label; el.title = title;
            Object.assign(el.style, { color:"var(--input-text,#ddd)", background:"var(--comfy-input-bg,#181818)", border:"1px solid var(--border-color,#666)", borderRadius:"4px", padding:"5px 9px", cursor:"pointer", fontSize:"12px" });
            return el;
        };

        const header = document.createElement("div");
        Object.assign(header.style, { display:"flex", alignItems:"center", justifyContent:"space-between", gap:"12px" });
        const title = document.createElement("strong");
        title.textContent = `DICTIONARY TAG PICKER — ${expectedPromptType.toUpperCase()}`;
        title.style.fontSize = "14px";
        const closeButton = button("×", "Close without adding tags");
        closeButton.style.fontSize = "18px";
        header.append(title, closeButton);

        const search = document.createElement("input");
        search.type = "text"; search.placeholder = "Search the entire dictionary..."; search.autocomplete = "off";
        Object.assign(search.style, { width:"100%", height:"30px", boxSizing:"border-box", padding:"5px 8px", color:"var(--input-text,#ddd)", background:"var(--comfy-input-bg,#181818)", border:"1px solid var(--border-color,#666)", borderRadius:"4px", fontSize:"12px" });

        const main = document.createElement("div");
        Object.assign(main.style, { display:"grid", gridTemplateColumns:"minmax(170px,32%) minmax(0,1fr)", gap:"9px", minHeight:"220px", overflow:"hidden" });
        const categories = document.createElement("div");
        const tagsPanel = document.createElement("div");
        [categories,tagsPanel].forEach(panel => Object.assign(panel.style, { minWidth:"0", minHeight:"0", overflow:"auto", padding:"7px", background:"var(--comfy-input-bg,#1b1b1b)", border:"1px solid var(--border-color,#555)", borderRadius:"5px" }));
        main.append(categories,tagsPanel);

        const selectedSection = document.createElement("div");
        const selectedTitle = document.createElement("div");
        selectedTitle.textContent = "SELECTED TAGS";
        Object.assign(selectedTitle.style, { fontSize:"10px", fontWeight:"700", marginBottom:"5px", color:"var(--descrip-text,#aaa)" });
        const selectedPanel = document.createElement("div");
        Object.assign(selectedPanel.style, { display:"flex", flexWrap:"wrap", alignContent:"flex-start", gap:"4px", minHeight:"42px", maxHeight:"105px", overflowY:"auto", padding:"7px", background:"var(--comfy-input-bg,#1b1b1b)", border:"1px solid var(--border-color,#555)", borderRadius:"5px" });
        selectedSection.append(selectedTitle,selectedPanel);

        const footer = document.createElement("div");
        Object.assign(footer.style, { display:"flex", alignItems:"center", justifyContent:"space-between", gap:"10px" });
        const count = document.createElement("span");
        count.textContent = "Selected: 0 tags";
        count.style.color = "var(--descrip-text,#aaa)";
        const actions = document.createElement("div");
        Object.assign(actions.style, { display:"flex", gap:"7px" });
        const cancel = button("Cancel");
        const add = button("Add Selected");
        add.disabled = true; add.style.opacity = ".45";
        actions.append(cancel,add); footer.append(count,actions);
        modal.append(header,search,main,selectedSection,footer);
        overlay.appendChild(modal); document.body.appendChild(overlay);

        const selected = [];
        const selectedIds = new Set();
        const expanded = new Set();
        let activeCategory = { is_favorites:true, name:"★ Favorites" };
        let closed = false;
        function closePicker() {
            if (closed) return;
            closed = true;
            document.removeEventListener("keydown", onKeyDown, true);
            overlay.remove();
        }
        function onKeyDown(event) {
            if (event.key === "Escape") { event.preventDefault(); closePicker(); }
        }
        document.addEventListener("keydown", onKeyDown, true);
        closeButton.addEventListener("click",closePicker);
        cancel.addEventListener("click",closePicker);
        overlay.addEventListener("mousedown",event => { if (event.target === overlay) closePicker(); });

        const favorites = () => allTags.filter(tag => tag.favorite);
        function categoryTags(category) {
            if (category?.is_favorites) return favorites();
            const ids = new Set((category?.tags || []).map(tag => tag.id));
            return allTags.filter(tag => ids.has(tag.id));
        }
        function renderSelected() {
            selectedPanel.replaceChildren();
            if (!selected.length) {
                const empty = document.createElement("span");
                empty.textContent = "No tags selected";
                empty.style.color = "var(--descrip-text,#888)";
                selectedPanel.appendChild(empty);
            }
            selected.forEach(tag => {
                const chip = document.createElement("span");
                Object.assign(chip.style, { display:"inline-flex", alignItems:"center", gap:"4px", maxWidth:"100%", padding:"3px 5px", borderRadius:"10px", background:"var(--comfy-input-bg,#303030)", border:"1px solid var(--border-color,#555)", fontSize:"10px", lineHeight:"14px" });
                const name = document.createElement("span");
                name.textContent = tag.text; name.style.overflowWrap = "anywhere";
                const remove = document.createElement("button");
                remove.type = "button"; remove.textContent = "×"; remove.title = `Remove ${tag.text}`;
                Object.assign(remove.style, { border:"0", padding:"0 1px", color:"var(--input-text,#ddd)", background:"transparent", cursor:"pointer", fontSize:"13px", lineHeight:"12px" });
                remove.addEventListener("click",() => {
                    const index = selected.findIndex(item => item.id === tag.id);
                    if (index >= 0) selected.splice(index,1);
                    selectedIds.delete(tag.id);
                    renderSelected(); renderTagList();
                });
                chip.append(name,remove); selectedPanel.appendChild(chip);
            });
            count.textContent = `Selected: ${selected.length} ${selected.length === 1 ? "tag" : "tags"}`;
            add.disabled = selected.length === 0;
            add.style.opacity = selected.length ? "1" : ".45";
            add.style.cursor = selected.length ? "pointer" : "not-allowed";
        }
        function toggleTag(tag) {
            if (selectedIds.has(tag.id)) {
                const index = selected.findIndex(item => item.id === tag.id);
                if (index >= 0) selected.splice(index,1);
                selectedIds.delete(tag.id);
            } else if (!selected.some(item => item.text === tag.text)) {
                selected.push(tag); selectedIds.add(tag.id);
            }
            renderSelected(); renderTagList();
        }
        function renderTagList() {
            tagsPanel.replaceChildren();
            const query = search.value.trim().toLocaleLowerCase();
            let visible = query
                ? allTags.filter(tag => tag.text.toLocaleLowerCase().split(/\s+/).some(word => word.startsWith(query)))
                : categoryTags(activeCategory);
            if (query) visible.sort((a,b) => Number(b.favorite)-Number(a.favorite) || a.text.localeCompare(b.text,undefined,{sensitivity:"base"}));
            if (!visible.length) {
                const empty = document.createElement("div");
                empty.textContent = query ? "No results" : "This category has no tags";
                empty.style.padding = "8px"; empty.style.color = "var(--descrip-text,#999)";
                tagsPanel.appendChild(empty); return;
            }
            visible.forEach(tag => {
                const row = document.createElement("label");
                Object.assign(row.style, { display:"flex", alignItems:"center", gap:"7px", padding:"5px 4px", borderBottom:"1px solid rgba(128,128,128,.14)", cursor:"pointer", fontSize:"12px" });
                const checkbox = document.createElement("input");
                checkbox.type = "checkbox"; checkbox.checked = selectedIds.has(tag.id); checkbox.style.margin = "0";
                checkbox.addEventListener("change",() => toggleTag(tag));
                const name = document.createElement("span");
                name.textContent = tag.text; name.style.flex = "1"; name.style.minWidth = "0"; name.style.overflowWrap = "anywhere";
                if (tag.favorite) {
                    const star = document.createElement("span");
                    star.textContent = "★"; star.title = "Favorite"; star.style.color = "#e7bd65"; star.style.marginRight = "5px";
                    name.prepend(star);
                }
                row.append(checkbox,name); tagsPanel.appendChild(row);
            });
        }
        function renderCategoryTree() {
            categories.replaceChildren();
            const favRow = document.createElement("div");
            Object.assign(favRow.style, { display:"flex", gap:"3px", padding:"2px 1px" });
            const favSpacer = document.createElement("span"); favSpacer.style.width = "17px";
            const favButton = button("★ Favorites");
            Object.assign(favButton.style, { flex:"1", textAlign:"left", borderColor:activeCategory?.is_favorites ? "var(--fg-color,#aaa)" : "transparent", background:activeCategory?.is_favorites ? "var(--comfy-input-bg,#383838)" : "transparent" });
            favButton.addEventListener("click",() => { activeCategory = {is_favorites:true,name:"★ Favorites"}; search.value = ""; renderCategoryTree(); renderTagList(); });
            favRow.append(favSpacer,favButton); categories.appendChild(favRow);

            function addRow(category,depth,key) {
                const children = category.categories || [];
                const row = document.createElement("div");
                Object.assign(row.style, { display:"flex", alignItems:"center", gap:"3px", padding:"2px 1px", paddingLeft:`${depth*13+1}px` });
                const disclosure = button(children.length ? (expanded.has(key) ? "▾" : "▸") : "·");
                Object.assign(disclosure.style, { width:"17px", padding:"1px", border:"0", background:"transparent", fontSize:"13px" });
                disclosure.disabled = !children.length;
                disclosure.addEventListener("click",() => { if (expanded.has(key)) expanded.delete(key); else expanded.add(key); renderCategoryTree(); });
                const select = button(category.name);
                Object.assign(select.style, { flex:"1", minWidth:"0", textAlign:"left", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", borderColor:activeCategory === category ? "var(--fg-color,#aaa)" : "transparent", background:activeCategory === category ? "var(--comfy-input-bg,#383838)" : "transparent" });
                select.addEventListener("click",() => { activeCategory = category; search.value = ""; renderCategoryTree(); renderTagList(); });
                row.append(disclosure,select); categories.appendChild(row);
                if (expanded.has(key)) children.forEach((child,index) => addRow(child,depth+1,`${key}/${index}`));
            }
            (promptType.categories || []).filter(category => !category?.is_favorites).forEach((category,index) => addRow(category,0,String(index)));
        }

        renderCategoryTree(); renderSelected(); renderTagList();
        search.addEventListener("input",renderTagList);
        add.addEventListener("click",() => {
            if (!selected.length) return;
            appendGroupTags(textarea,source,node,selected.map(tag => tag.text));
            closePicker();
        });
        search.focus();
    }).catch(error => console.warn("TAG MANAGER: Could not open Dictionary Tag Picker.",error));
}