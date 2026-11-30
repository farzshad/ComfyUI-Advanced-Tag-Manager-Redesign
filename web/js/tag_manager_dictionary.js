
import { app } from "../../../scripts/app.js";
import { api } from "../../../scripts/api.js";
import { invalidateTagDictionaryCache } from "./tag_manager_labels.js";

const COMMAND_ID = "TAG_MANAGER.OpenDictionary";

let overlay=null,dictionary=null,activePromptType=null,selectedCategory=null,selectedGroupCategory=null,selectedGroup=null,selectedTagGroups=false,statusElement=null,searchText="";
const selectedBulkTagIds=new Set();
let lastTagUndo=null;
const expandedCategories=new Set();
let tagGroupsRootExpanded=[false,false];
let expandedGroupCategoriesByType=[new Set(),new Set()];
function getPromptTypes(){return dictionary?.prompt_types||[];}
function getCategories(typeIndex=activePromptType){return typeIndex===null?[]:(getPromptTypes()[typeIndex]?.categories||[]);}
function getActivePromptType(){return activePromptType===null?null:getPromptTypes()[activePromptType]||null;}
function isFavoritesCategory(category){return category?.is_favorites===true;}
function getGroupCategories(typeIndex=activePromptType){return typeIndex===null?[]:(getPromptTypes()[typeIndex]?.tag_group_categories||[]);}
function isGroupParentCategory(category){return Boolean((category?.categories||[]).length>0);}
function isGroupLeafCategory(category){return Boolean(category&&(category.categories||[]).length===0);}
function walkGroupCategories(categories,callback,prefix=[]){(categories||[]).forEach((item,index)=>{const path=[...prefix,index];callback(item,path);walkGroupCategories(item.categories||[],callback,path);});}
function getGroupCategoryAtPath(path,typeIndex=activePromptType){let list=getGroupCategories(typeIndex),item=null;for(const index of path||[]){item=list[index];if(!item)return null;list=item.categories||[];}return item;}
function findGroupCategoryPath(target,typeIndex=activePromptType,list=getGroupCategories(typeIndex),prefix=[]){for(let i=0;i<list.length;i++){const item=list[i],path=[...prefix,i];if(item===target)return path;const found=findGroupCategoryPath(target,typeIndex,item.categories||[],path);if(found)return found;}return null;}
function findGroupCategoryByNamePath(names,typeIndex=activePromptType){let list=getGroupCategories(typeIndex),found=null;for(const name of names||[]){found=list.find(item=>item.name===name)||null;if(!found)return null;list=found.categories||[];}return found;}
function getGroupCategoryNamePath(category,typeIndex=activePromptType){const path=findGroupCategoryPath(category,typeIndex);return path?path.map((_,i)=>getGroupCategoryAtPath(path.slice(0,i+1),typeIndex)?.name).filter(Boolean):null;}
function findParentGroupCategory(target,typeIndex=activePromptType,list=getGroupCategories(typeIndex)){for(const item of list){if((item.categories||[]).includes(target))return item;const found=findParentGroupCategory(target,typeIndex,item.categories||[]);if(found)return found;}return null;}
function findGroupLocation(groupOrId,typeIndex=activePromptType){const targetId=typeof groupOrId==="string"?groupOrId:groupOrId?.id;let found=null;walkGroupCategories(getGroupCategories(typeIndex),(category,path)=>{if(found||isGroupParentCategory(category))return;const groups=category.tag_groups||[];const index=groups.findIndex(item=>item===groupOrId||(targetId&&item.id===targetId));if(index>=0)found={category,path,index,group:groups[index]};});return found;}
function getAllTagGroups(typeIndex=activePromptType){const groups=[];walkGroupCategories(getGroupCategories(typeIndex),(category,path)=>{if(isGroupParentCategory(category))return;const trail=path.map((_,i)=>getGroupCategoryAtPath(path.slice(0,i+1),typeIndex)?.name).filter(Boolean).join(" › ");(category.tag_groups||[]).forEach(group=>groups.push({group,category,path,trail}));});return groups;}
function getTagGroups(typeIndex=activePromptType){return getAllTagGroups(typeIndex).map(entry=>entry.group);}
function recursiveGroupCount(category){if(!category)return 0;if(isGroupParentCategory(category))return (category.categories||[]).reduce((sum,child)=>sum+recursiveGroupCount(child),0);return (category.tag_groups||[]).length;}
function expandGroupCategoryBranch(category,typeIndex=activePromptType){if(typeIndex===null)return;tagGroupsRootExpanded[typeIndex]=true;const set=expandedGroupCategoriesByType[typeIndex];set.clear();if(!category)return;const path=findGroupCategoryPath(category,typeIndex);if(path){for(let i=1;i<=path.length;i++)set.add(categoryPathKey(path.slice(0,i)));}}
function expandGroupCategoryAncestorsOnly(category,typeIndex=activePromptType){if(typeIndex===null)return;tagGroupsRootExpanded[typeIndex]=true;const set=expandedGroupCategoriesByType[typeIndex];set.clear();if(!category)return;const path=findGroupCategoryPath(category,typeIndex);if(path){for(let i=1;i<path.length;i++)set.add(categoryPathKey(path.slice(0,i)));}}
function collectTagIds(categories,result=new Set()){(categories||[]).forEach(category=>{(category.tags||[]).forEach(tag=>{if(tag?.id)result.add(tag.id);});collectTagIds(category.categories||[],result);});return result;}
function findTagById(tagId,typeIndex=activePromptType){let found=null;walkCategories(getCategories(typeIndex),category=>{if(!found)found=(category.tags||[]).find(tag=>tag?.id===tagId)||null;});return found;}
function groupTags(group,typeIndex=activePromptType){return (group?.tag_ids||[]).map(id=>findTagById(id,typeIndex)).filter(Boolean);}
function categoryPathKey(path){return path.join(".");}
function getCategoryAtPath(path,typeIndex=activePromptType){let list=getCategories(typeIndex),item=null;for(const index of path||[]){item=list[index];if(!item)return null;list=item.categories||[];}return item;}
function findCategoryPath(target,typeIndex=activePromptType,list=getCategories(typeIndex),prefix=[]){for(let i=0;i<list.length;i++){const item=list[i],path=[...prefix,i];if(item===target)return path;const found=findCategoryPath(target,typeIndex,item.categories||[],path);if(found)return found;}return null;}
function walkCategories(categories,callback,prefix=[]){(categories||[]).forEach((item,index)=>{const path=[...prefix,index];callback(item,path);if(!isFavoritesCategory(item))walkCategories(item.categories||[],callback,path);});}
function getCategoryListForParent(parent=selectedCategory,typeIndex=activePromptType){return parent?(parent.categories||=[]):getCategories(typeIndex);}
function isDescendantPath(candidate,parent){return candidate.length>parent.length&&parent.every((part,index)=>candidate[index]===part);}
function favoriteTagCount(categories){let count=0;walkCategories(categories,item=>{if(!isFavoritesCategory(item))(item.tags||[]).forEach(tag=>{if(tag?.favorite)count++;});});return count;}
function recursiveTagCount(category){let count=(category?.tags||[]).length;(category?.categories||[]).forEach(child=>{if(!isFavoritesCategory(child))count+=recursiveTagCount(child);});return count;}
function collectTagsInCategory(category,result=[]){(category?.tags||[]).forEach(tag=>result.push(tag));(category?.categories||[]).forEach(child=>{if(!isFavoritesCategory(child))collectTagsInCategory(child,result);});return result;}
function findTagLocation(tag,typeIndex=activePromptType){let found=null;walkCategories(getCategories(typeIndex),category=>{const index=(category.tags||[]).indexOf(tag);if(index>=0)found={category,index};});return found;}
function collectFavoriteTags(typeIndex=activePromptType){const result=[];walkCategories(getCategories(typeIndex),(category,path)=>{if(!isFavoritesCategory(category))(category.tags||[]).forEach(tag=>{if(tag?.favorite)result.push({tag,category,path});});});return result;}
function expandSelectedCategory(category,typeIndex=activePromptType){expandedCategories.clear();if(!category)return;const path=findCategoryPath(category,typeIndex);if(path){for(let i=1;i<=path.length;i++)expandedCategories.add(categoryPathKey(path.slice(0,i)));}}
function getLibraryTagTextSet(typeIndex){const existing=new Set();const type=getPromptTypes()[typeIndex];if(type)walkCategories(type.categories||[],category=>{if(!isFavoritesCategory(category))(category.tags||[]).forEach(tag=>{const value=tagText(tag).trim();if(value)existing.add(value.toLocaleLowerCase());});});return existing;}
function hasTagTextInLibrary(value,typeIndex,excludeTag=null){const key=value.trim().toLocaleLowerCase();let found=false;const type=getPromptTypes()[typeIndex];if(!type)return false;walkCategories(type.categories||[],category=>{if(!found&&!isFavoritesCategory(category))found=(category.tags||[]).some(tag=>tag!==excludeTag&&tagText(tag).trim().toLocaleLowerCase()===key);});return found;}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function showStatus(message, error = false) {
    if (!statusElement) return;
    statusElement.textContent = message;
    statusElement.style.color = error ? "#ff7777" : "#a8dca8";
}

async function loadDictionary(){
 const response=await api.fetchApi("/tag_manager/dictionary");if(!response.ok)throw Error(`HTTP ${response.status}`);
 dictionary=await response.json();if(!dictionary||!Array.isArray(dictionary.prompt_types)||dictionary.prompt_types.length!==2)throw Error("Invalid dictionary format.");
 selectedBulkTagIds.clear();lastTagUndo=null;activePromptType=null;selectedCategory=null;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;expandedCategories.clear();tagGroupsRootExpanded=[false,false];expandedGroupCategoriesByType=[new Set(),new Set()];searchText="";
}
function findCategoryByNamePath(names,typeIndex=activePromptType){
 let list=getCategories(typeIndex),found=null;for(const name of names||[]){found=list.find(item=>item.name===name)||null;if(!found)return null;list=found.categories||[];}return found;
}
function getCategoryNamePath(category,typeIndex=activePromptType){const path=findCategoryPath(category,typeIndex);return path?path.map((_,i)=>getCategoryAtPath(path.slice(0,i+1),typeIndex)?.name).filter(Boolean):null;}
function findTagLocationById(tagId,typeIndex=activePromptType){let found=null;walkCategories(getCategories(typeIndex),category=>{if(found)return;const index=(category.tags||[]).findIndex(tag=>tag?.id===tagId);if(index>=0)found={category,index,tag:category.tags[index]};});return found;}
async function saveDictionary(preserveTagUndo=false){
 if(!preserveTagUndo)lastTagUndo=null;
 const activeName=getActivePromptType()?.name||null,selectedPath=selectedCategory?findCategoryPath(selectedCategory):null;
 const selectedNames=selectedPath?selectedPath.map((_,i)=>getCategoryAtPath(selectedPath.slice(0,i+1))?.name):null;
 const selectedGroupCatNames=selectedGroupCategory?getGroupCategoryNamePath(selectedGroupCategory):null;
 const selectedName=selectedCategory?.name||null,selectedGroupId=selectedGroup?.id||null,wasTagGroupsSelected=selectedTagGroups;
 const prevRootExpanded=[...tagGroupsRootExpanded],prevGroupExpanded=expandedGroupCategoriesByType.map(set=>new Set(set));
 showStatus("Saving...");
 try{
  const response=await api.fetchApi("/tag_manager/dictionary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(dictionary)});
  const result=await response.json();if(!response.ok||!result.success)throw Error(result.error||`HTTP ${response.status}`);
  if(result.dictionary){dictionary=result.dictionary;invalidateTagDictionaryCache();activePromptType=activeName?getPromptTypes().findIndex(item=>item.name===activeName):null;if(activePromptType<0)activePromptType=null;
   selectedCategory=selectedNames&&activePromptType!==null?findCategoryByNamePath(selectedNames):null;
   if(!selectedCategory&&selectedName&&activePromptType!==null)walkCategories(getCategories(),item=>{if(!selectedCategory&&item.name===selectedName)selectedCategory=item;});
   selectedGroupCategory=selectedGroupCatNames&&activePromptType!==null?findGroupCategoryByNamePath(selectedGroupCatNames):null;
   const groupLoc=selectedGroupId&&activePromptType!==null?findGroupLocation(selectedGroupId):null;
   selectedGroup=groupLoc?.group||null;if(groupLoc?.category)selectedGroupCategory=groupLoc.category;
   selectedTagGroups=wasTagGroupsSelected;
   expandedCategories.clear();if(selectedCategory){const path=findCategoryPath(selectedCategory);if(path)for(let i=1;i<=path.length;i++)expandedCategories.add(categoryPathKey(path.slice(0,i)));}
   tagGroupsRootExpanded=prevRootExpanded;
   expandedGroupCategoriesByType=prevGroupExpanded;
   if(activePromptType!==null&&(selectedGroupCategory||selectedGroup)){
    expandGroupCategoryBranch(selectedGroupCategory||groupLoc?.category,activePromptType);
   }
  }
  showStatus("Saved successfully.");renderPanel();return true;
 }catch(error){console.error("[TAG_MANAGER] Save failed:",error);showStatus(`Save failed: ${error.message}`,true);return false;}
}

function closePanel() {
    if (!overlay) return;

    document.removeEventListener("keydown", handleKeyDown);
    overlay.remove();
    selectedBulkTagIds.clear();

    overlay = null;
    statusElement = null;
}

function handleKeyDown(event) {
    if (event.key === "Escape") {
        const dialog = overlay?.querySelector(".tm-dialog-backdrop");

        if (dialog) {
            dialog.remove();
        } else {
            closePanel();
        }
    }
}

function button(label, callback, className = "") {
    const node = el("button", `tm-button ${className}`, label);
    node.type = "button";
    node.addEventListener("click", callback);
    return node;
}

function tagText(tag) {
    return typeof tag === "string" ? tag : (tag?.text || "");
}

function createTag(text) {
    return {
        id: globalThis.crypto?.randomUUID?.() || `tag-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        text,
        favorite: false
    };
}

// --------------------------------------------------
// INPUT DIALOG
// --------------------------------------------------

function showInputDialog(title, initialValue, placeholder, saveLabel, callback) {
    const panel = overlay.querySelector(".tm-panel");

    const backdrop = el("div", "tm-dialog-backdrop");
    const dialog = el("div", "tm-dialog");

    const heading = el("div", "tm-dialog-title", title);

    const input = el("input", "tm-dialog-input");
    input.type = "text";
    input.value = initialValue || "";
    input.placeholder = placeholder || "";
    input.autocomplete = "off";

    const actions = el("div", "tm-dialog-actions");

    actions.appendChild(button("Cancel", () => backdrop.remove()));

    const save = button(saveLabel || "Save", () => {
        callback(input.value);
        backdrop.remove();
    }, "tm-primary");

    actions.appendChild(save);

    dialog.appendChild(heading);
    dialog.appendChild(input);
    dialog.appendChild(actions);

    backdrop.appendChild(dialog);
    panel.appendChild(backdrop);

    input.focus();
    input.select();

    input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            save.click();
        }
    });
}

function showTextareaDialog(title, initialValue, placeholder, saveLabel, callback) {
    const panel = overlay.querySelector(".tm-panel");
    const backdrop = el("div", "tm-dialog-backdrop");
    const dialog = el("div", "tm-dialog");
    const heading = el("div", "tm-dialog-title", title);
    const textarea = el("textarea", "tm-dialog-textarea");
    textarea.value = initialValue || "";
    textarea.placeholder = placeholder || "";
    textarea.rows = 4;
    const actions = el("div", "tm-dialog-actions");
    actions.appendChild(button("Cancel", () => backdrop.remove()));
    const save = button(saveLabel || "Save", () => {
        callback(textarea.value);
        backdrop.remove();
    }, "tm-primary");
    actions.appendChild(save);
    dialog.append(heading, textarea, actions);
    backdrop.appendChild(dialog);
    panel.appendChild(backdrop);
    textarea.focus();
}

// --------------------------------------------------
// CONFIRMATION DIALOG
// --------------------------------------------------

function showConfirmDialog(title, message, confirmLabel, callback) {
    const panel = overlay.querySelector(".tm-panel");

    const backdrop = el("div", "tm-dialog-backdrop");
    const dialog = el("div", "tm-dialog");

    const heading = el("div", "tm-dialog-title", title);
    const description = el("div", "tm-dialog-message", message);

    const actions = el("div", "tm-dialog-actions");

    actions.appendChild(button("Cancel", () => backdrop.remove()));

    actions.appendChild(
        button(confirmLabel || "Delete", () => {
            backdrop.remove();
            callback();
        }, "tm-danger")
    );

    dialog.appendChild(heading);
    dialog.appendChild(description);
    dialog.appendChild(actions);

    backdrop.appendChild(dialog);
    panel.appendChild(backdrop);
}

// --------------------------------------------------
// CATEGORY MANAGEMENT
// --------------------------------------------------

function addCategory(){
 if(activePromptType===null){showStatus("Open Positive or Negative Prompts first.",true);return;}
 if(selectedTagGroups||selectedGroup||selectedGroupCategory){showStatus("Use the Tag Groups controls to create or manage group categories.",true);return;}
 if(isFavoritesCategory(selectedCategory)){showStatus("Favorites cannot contain categories.",true);return;}
 const siblings=getCategoryListForParent(selectedCategory);
 showInputDialog("Add category","","Enter category name...","Add",async value=>{
  const name=value.trim().replace(/\s+/g," ");if(!name){showStatus("Category name cannot be empty.",true);return;}
  if(siblings.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A category with this name already exists at this level.",true);return;}
  const category={name,tags:[],categories:[]};siblings.push(category);selectedCategory=category;
  const path=findCategoryPath(category);for(let i=1;i<=path.length;i++)expandedCategories.add(categoryPathKey(path.slice(0,i)));
  searchText="";overlay.querySelector(".tm-search").value="";await saveDictionary();
 });
}
function findParentCategory(target,typeIndex=activePromptType,list=getCategories(typeIndex)){for(const item of list){if((item.categories||[]).includes(target))return item;const found=findParentCategory(target,typeIndex,item.categories||[]);if(found)return found;}return null;}
function renameCategory(){
 const category=selectedCategory;if(!category||isFavoritesCategory(category))return;
 const parent=findParentCategory(category),siblings=parent?parent.categories:getCategories();
 showInputDialog("Rename category",category.name,"Enter new category name...","Save",async value=>{
  const name=value.trim().replace(/\s+/g," ");if(!name){showStatus("Category name cannot be empty.",true);return;}
  if(siblings.some(item=>item!==category&&item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A category with this name already exists at this level.",true);return;}
  category.name=name;await saveDictionary();
 });
}
async function moveCategoryToParent(category,newParent,destType,sourceType=destType){
 if(!category||isFavoritesCategory(category)||isFavoritesCategory(newParent))return;
 const sourcePath=findCategoryPath(category,sourceType);if(!sourcePath||newParent===category)return;
 const destPath=newParent?findCategoryPath(newParent,destType):[];
 if(destPath&&sourceType===destType&&isDescendantPath(destPath,sourcePath)){showStatus("A category cannot be moved inside itself or one of its descendants.",true);return;}
 const oldParent=getCategoryAtPath(sourcePath.slice(0,-1),sourceType),sourceList=oldParent?oldParent.categories:getCategories(sourceType),oldIndex=sourcePath[sourcePath.length-1];
 const destinationList=newParent?(newParent.categories||=[]):getCategories(destType);
 if(destinationList.some(item=>item!==category&&item.name.toLocaleLowerCase()===category.name.toLocaleLowerCase())){showStatus("A category with that name already exists at the destination.",true);return;}
 sourceList.splice(oldIndex,1);destinationList.push(category);activePromptType=destType;selectedCategory=category;expandedCategories.clear();
 const path=findCategoryPath(category,destType);for(let i=1;i<path.length;i++)expandedCategories.add(categoryPathKey(path.slice(0,i)));
 await saveDictionary();showStatus(`Moved "${category.name}" inside "${newParent?.name||"the main category level"}".`);
}
async function moveCategoryToPosition(category,target,position,destType,sourceType=destType){
 if(!category||!target||category===target||isFavoritesCategory(category)||isFavoritesCategory(target))return;
 const sourcePath=findCategoryPath(category,sourceType),targetPath=findCategoryPath(target,destType);if(!sourcePath||!targetPath)return;
 if(sourceType===destType&&isDescendantPath(targetPath,sourcePath)){showStatus("A category cannot be placed relative to one of its own descendants.",true);return;}
 const sourceParent=getCategoryAtPath(sourcePath.slice(0,-1),sourceType),sourceList=sourceParent?sourceParent.categories:getCategories(sourceType),sourceIndex=sourcePath[sourcePath.length-1];
 const destinationParent=getCategoryAtPath(targetPath.slice(0,-1),destType),destinationList=destinationParent?destinationParent.categories:getCategories(destType);
 if(destinationList.some(item=>item!==category&&item.name.toLocaleLowerCase()===category.name.toLocaleLowerCase())){showStatus("A category with that name already exists at the destination level.",true);return;}
 let insertionIndex=targetPath[targetPath.length-1]+(position==="after"?1:0);const sameList=sourceList===destinationList;
 if(sameList&&sourceIndex<insertionIndex)insertionIndex--;if(sameList&&sourceIndex===insertionIndex)return;
 sourceList.splice(sourceIndex,1);destinationList.splice(Math.max(0,Math.min(insertionIndex,destinationList.length)),0,category);
 activePromptType=destType;selectedCategory=category;expandedCategories.clear();const nextPath=findCategoryPath(category,destType);
 if(nextPath)for(let i=1;i<nextPath.length;i++)expandedCategories.add(categoryPathKey(nextPath.slice(0,i)));
 await saveDictionary();showStatus(`Reordered "${category.name}" successfully.`);
}
function deleteCategory(){
 const category=selectedCategory;if(!category||isFavoritesCategory(category))return;
 showConfirmDialog("Delete category?",`Delete "${category.name}" and all its nested categories and tags?`,"Delete",async()=>{
  const path=findCategoryPath(category);if(!path)return;const parent=getCategoryAtPath(path.slice(0,-1)),siblings=parent?parent.categories:getCategories();
  siblings.splice(path[path.length-1],1);selectedCategory=parent;await saveDictionary();
 });
}

// --------------------------------------------------
// TAG MANAGEMENT
// --------------------------------------------------

// --------------------------------------------------
// TAG MANAGEMENT
// --------------------------------------------------

function getTagCollection(category){if(!category||isFavoritesCategory(category))return null;return category.tags||(category.tags=[]);}
function addTag(inputElement=null){
 if(activePromptType===null||!selectedCategory||isFavoritesCategory(selectedCategory)){showStatus("Select a category first.",true);return;}
 const collection=getTagCollection(selectedCategory),source=inputElement||overlay.querySelector(".tm-search"),value=(source?.value||"").replace(/\s+/g," ").trim();
 if(!value){showStatus("Enter a tag first.",true);source?.focus();return;}
 const existing=findDuplicateTagLocations(value,activePromptType);
 if(existing.length){showDuplicateResolution([{text:value,locations:existing}],async choices=>{
  if(choices[0]==="ignore")return;
  if(choices[0]==="delete")removeAllMatchingTags(value,activePromptType);
  const currentCollection=getTagCollection(selectedCategory);currentCollection.push(createTag(value));if(inputElement){inputElement.value="";inputElement.focus();}else{searchText="";source.value="";}await saveDictionary();
 });return;}
 collection.push(createTag(value));if(inputElement){inputElement.value="";inputElement.focus();}else{searchText="";source.value="";}saveDictionary();
}
function toggleFavorite(tag){if(!tag)return;tag.favorite=!tag.favorite;saveDictionary();}
function editTag(tag){
 const location=findTagLocation(tag);if(!location)return;
 showInputDialog("Edit tag",tagText(tag),"Enter tag...","Save",async value=>{
  const next=value.replace(/\s+/g," ").trim();if(!next){showStatus("Tag cannot be empty.",true);return;}
  tag.text=next;await saveDictionary();
 });
}
// --------------------------------------------------
// TAG GROUP MANAGEMENT
// --------------------------------------------------


function moveSelectedTags(){
 if(activePromptType===null)return;
 const selected=[];walkCategories(getCategories(),category=>(category.tags||[]).forEach((tag,index)=>{if(selectedBulkTagIds.has(tag.id))selected.push({tag,category,index,sourcePath:getCategoryNamePath(category)});}));
 if(!selected.length){selectedBulkTagIds.clear();renderPanel();return;}
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-import-destination-dialog");
 const heading=el("div","tm-dialog-title","BULK MOVE TAGS"),help=el("div","tm-dialog-message",`Move ${selected.length} selected tags within ${getActivePromptType().name}. Choose a destination category.`);
 const tree=el("div","tm-import-destination-tree"),actions=el("div","tm-dialog-actions");let destination=null;
 const render=(items,depth=0)=>items.forEach(category=>{if(isFavoritesCategory(category))return;const row=el("label","tm-move-destination-row");row.style.paddingLeft=`${8+depth*18}px`;const radio=el("input");radio.type="radio";radio.name="tm-bulk-move-destination";radio.addEventListener("change",()=>destination=category);row.append(radio,el("span","",category.name));tree.appendChild(row);render(category.categories||[],depth+1);});
 render(getCategories());actions.appendChild(button("Cancel",()=>backdrop.remove()));
 actions.appendChild(button("Move",async()=>{
  if(!destination){showStatus("Choose a destination category.",true);return;}const moving=selected.filter(item=>item.category!==destination);
  if(!moving.length){showStatus("All selected tags are already in that category.",true);backdrop.remove();return;}
  const entry={type:"move",promptTypeName:getActivePromptType().name,items:moving.map(item=>({tagId:item.tag.id,sourcePath:item.sourcePath,sourceIndex:item.index}))},snapshot=JSON.stringify(dictionary);
  const byCategory=new Map();moving.forEach(item=>{if(!byCategory.has(item.category))byCategory.set(item.category,[]);byCategory.get(item.category).push(item);});
  byCategory.forEach((items,category)=>items.sort((a,b)=>b.index-a.index).forEach(item=>category.tags.splice(item.index,1)));
  const target=destination.tags||(destination.tags=[]);moving.forEach(item=>target.push(item.tag));
  selectedBulkTagIds.clear();selectedCategory=destination;selectedGroup=null;selectedTagGroups=false;expandSelectedCategory(destination);backdrop.remove();
  const saved=await saveDictionary(true);if(saved){lastTagUndo=entry;renderPanel();showStatus(`Moved ${moving.length} tags successfully. You can undo this move.`);}else{dictionary=JSON.parse(snapshot);renderPanel();}
 },"tm-primary"));
 dialog.append(heading,help,tree,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function deleteSelectedTags(){
 if(activePromptType===null)return;
 const selected=[];walkCategories(getCategories(),category=>(category.tags||[]).forEach((tag,index)=>{if(selectedBulkTagIds.has(tag.id))selected.push({tag,category,index,sourcePath:getCategoryNamePath(category)});}));
 if(!selected.length){selectedBulkTagIds.clear();renderPanel();return;}
 showConfirmDialog("Delete selected tags?",`Permanently delete ${selected.length} selected tags? Their tag-group references will also be removed. You can undo this deletion.`,"Delete",async()=>{
  const entry={type:"delete",promptTypeName:getActivePromptType().name,items:selected.map(item=>({tagId:item.tag.id,tagData:JSON.parse(JSON.stringify(item.tag)),sourcePath:item.sourcePath,sourceIndex:item.index,
   groupRefs:getTagGroups().flatMap(group=>(group.tag_ids||[]).map((id,index)=>id===item.tag.id?{groupId:group.id,index}:null).filter(Boolean))}))};
  const snapshot=JSON.stringify(dictionary),deletedIds=new Set(selected.map(item=>item.tag.id)),byCategory=new Map();
  selected.forEach(item=>{if(!byCategory.has(item.category))byCategory.set(item.category,[]);byCategory.get(item.category).push(item);});
  byCategory.forEach((items,category)=>items.sort((a,b)=>b.index-a.index).forEach(item=>category.tags.splice(item.index,1)));
  getTagGroups().forEach(group=>{group.tag_ids=(group.tag_ids||[]).filter(id=>!deletedIds.has(id));});selectedBulkTagIds.clear();
  const saved=await saveDictionary(true);if(saved){lastTagUndo=entry;renderPanel();showStatus(`Deleted ${selected.length} tags. You can undo this deletion.`);}else{dictionary=JSON.parse(snapshot);renderPanel();}
 });
}
async function undoLastTagAction(){
 const entry=lastTagUndo;if(!entry)return;const typeIndex=getPromptTypes().findIndex(item=>item.name===entry.promptTypeName);
 if(typeIndex<0){showStatus("Cannot undo: the original prompt library no longer exists.",true);return;}
 const plans=entry.items.map(item=>({item,category:findCategoryByNamePath(item.sourcePath,typeIndex)}));
 if(plans.some(plan=>!plan.category)){showStatus("Cannot undo: an original category could not be found.",true);return;}
 if(entry.type==="move"){
  const current=entry.items.map(item=>({item,location:findTagLocationById(item.tagId,typeIndex)}));
  if(current.some(item=>!item.location)){showStatus("Cannot undo: one or more moved tags could not be found.",true);return;}
  const snapshot=JSON.stringify(dictionary),liveTags=new Map(current.map(item=>[item.item.tagId,item.location.tag])),byCurrentCategory=new Map();
  current.forEach(item=>{if(!byCurrentCategory.has(item.location.category))byCurrentCategory.set(item.location.category,[]);byCurrentCategory.get(item.location.category).push(item);});
  byCurrentCategory.forEach((items,category)=>items.sort((a,b)=>b.location.index-a.location.index).forEach(({location})=>category.tags.splice(location.index,1)));
  plans.sort((a,b)=>a.item.sourcePath.join("\u0000").localeCompare(b.item.sourcePath.join("\u0000"))||a.item.sourceIndex-b.item.sourceIndex)
   .forEach(({item,category})=>category.tags.splice(Math.min(item.sourceIndex,category.tags.length),0,liveTags.get(item.tagId)));
  activePromptType=typeIndex;selectedCategory=plans[0]?.category||null;selectedGroup=null;selectedTagGroups=false;selectedBulkTagIds.clear();
  const saved=await saveDictionary(true);if(saved){lastTagUndo=null;renderPanel();showStatus("Last tag move undone.");}else{dictionary=JSON.parse(snapshot);renderPanel();}return;
 }
 if(entry.type==="delete"){
  if(entry.items.some(item=>findTagById(item.tagId,typeIndex))){showStatus("Cannot undo: a deleted tag ID is already in use.",true);return;}
  const snapshot=JSON.stringify(dictionary);
  plans.sort((a,b)=>a.item.sourcePath.join("\u0000").localeCompare(b.item.sourcePath.join("\u0000"))||a.item.sourceIndex-b.item.sourceIndex)
   .forEach(({item,category})=>category.tags.splice(Math.min(item.sourceIndex,category.tags.length),0,JSON.parse(JSON.stringify(item.tagData))));
  const refs=entry.items.flatMap(item=>(item.groupRefs||[]).map(ref=>({...ref,tagId:item.tagId}))).sort((a,b)=>a.groupId.localeCompare(b.groupId)||a.index-b.index);
  refs.forEach(ref=>{const group=getTagGroups(typeIndex).find(item=>item.id===ref.groupId);if(group){group.tag_ids=group.tag_ids||[];if(!group.tag_ids.includes(ref.tagId))group.tag_ids.splice(Math.min(ref.index,group.tag_ids.length),0,ref.tagId);}});
  activePromptType=typeIndex;selectedCategory=plans[0]?.category||null;selectedGroup=null;selectedTagGroups=false;selectedBulkTagIds.clear();
  const saved=await saveDictionary(true);if(saved){lastTagUndo=null;renderPanel();showStatus("Last tag deletion undone.");}else{dictionary=JSON.parse(snapshot);renderPanel();}
 }
}

function addTagGroupCategory(){
 if(activePromptType===null){showStatus("Open Positive or Negative Prompts first.",true);return;}
 const parent=selectedGroupCategory&&!selectedTagGroups?selectedGroupCategory:null;
 if(parent&&(parent.tag_groups||[]).length>0){
  showStatus(`"${parent.name}" directly contains Tag Groups. Move its Tag Groups out before adding subcategories, or select "Tag Groups" to create a top-level category.`,true);
  return;
 }
 const siblings=parent?(parent.categories||(parent.categories=[])):getGroupCategories();
 const title=parent?`Add subcategory in "${parent.name}"`:"Add Tag Group category";
 showInputDialog(title,"","Enter category name...","Add",async value=>{
  const name=value.trim().replace(/\s+/g," ");
  if(!name){showStatus("Category name cannot be empty.",true);return;}
  if(siblings.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A category with this name already exists at this level.",true);return;}
  const category={name,tag_groups:[],categories:[]};
  siblings.push(category);
  selectedCategory=null;
  selectedTagGroups=false;
  selectedGroup=null;
  selectedGroupCategory=category;
  expandGroupCategoryBranch(category,activePromptType);
  searchText="";
  const searchEl=overlay.querySelector(".tm-search");
  if(searchEl)searchEl.value="";
  await saveDictionary();
 });
}
function renameTagGroupCategory(){
 const category=selectedGroupCategory;if(!category)return;
 const parent=findParentGroupCategory(category),siblings=parent?parent.categories:getGroupCategories();
 showInputDialog("Rename Tag Group category",category.name,"Enter new category name...","Save",async value=>{
  const name=value.trim().replace(/\s+/g," ");
  if(!name){showStatus("Category name cannot be empty.",true);return;}
  if(siblings.some(item=>item!==category&&item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A category with this name already exists at this level.",true);return;}
  category.name=name;await saveDictionary();
 });
}
function deleteTagGroupCategory(){
 const category=selectedGroupCategory;if(!category)return;
 const totalGroups=recursiveGroupCount(category);
 const suffix=totalGroups?` and its ${totalGroups} nested Tag Group(s)`:"";
 showConfirmDialog("Delete Tag Group category?",`Delete "${category.name}"${suffix}? Original dictionary tags will not be deleted.`,"Delete",async()=>{
  const path=findGroupCategoryPath(category);if(!path)return;
  const parent=getGroupCategoryAtPath(path.slice(0,-1)),siblings=parent?parent.categories:getGroupCategories();
  siblings.splice(path[path.length-1],1);
  selectedGroupCategory=parent;
  selectedGroup=null;
  selectedTagGroups=!parent;
  if(parent)expandGroupCategoryBranch(parent,activePromptType);
  await saveDictionary();
 });
}
async function moveGroupCategoryToParent(category,newParent,destType,sourceType=destType){
 if(!category||sourceType!==destType||newParent===category)return;
 const sourcePath=findGroupCategoryPath(category,sourceType);if(!sourcePath)return;
 const destPath=newParent?findGroupCategoryPath(newParent,destType):[];
 if(destPath&&isDescendantPath(destPath,sourcePath)){showStatus("A category cannot be moved inside itself or one of its descendants.",true);return;}
 if(newParent&&(newParent.tag_groups||[]).length>0){showStatus(`Cannot move "${category.name}" into "${newParent.name}" because "${newParent.name}" directly contains Tag Groups.`,true);return;}
 const oldParent=getGroupCategoryAtPath(sourcePath.slice(0,-1),sourceType),sourceList=oldParent?oldParent.categories:getGroupCategories(sourceType),oldIndex=sourcePath[sourcePath.length-1];
 const destinationList=newParent?(newParent.categories||(newParent.categories=[])):getGroupCategories(destType);
 if(destinationList.some(item=>item!==category&&item.name.toLocaleLowerCase()===category.name.toLocaleLowerCase())){showStatus("A category with that name already exists at the destination.",true);return;}
 sourceList.splice(oldIndex,1);destinationList.push(category);
 activePromptType=destType;selectedCategory=null;selectedTagGroups=false;selectedGroup=null;selectedGroupCategory=category;
 expandGroupCategoryBranch(category,destType);
 await saveDictionary();
 showStatus(`Moved "${category.name}" into "${newParent?.name||"Tag Groups"}".`);
}
async function moveGroupCategoryToPosition(category,target,position,destType,sourceType=destType){
 if(!category||!target||category===target||sourceType!==destType)return;
 const sourcePath=findGroupCategoryPath(category,sourceType),targetPath=findGroupCategoryPath(target,destType);
 if(!sourcePath||!targetPath)return;
 if(isDescendantPath(targetPath,sourcePath)){showStatus("A category cannot be placed relative to one of its own descendants.",true);return;}
 const sourceParent=getGroupCategoryAtPath(sourcePath.slice(0,-1),sourceType),sourceList=sourceParent?sourceParent.categories:getGroupCategories(sourceType),sourceIndex=sourcePath[sourcePath.length-1];
 const destinationParent=getGroupCategoryAtPath(targetPath.slice(0,-1),destType),destinationList=destinationParent?destinationParent.categories:getGroupCategories(destType);
 if(destinationList.some(item=>item!==category&&item.name.toLocaleLowerCase()===category.name.toLocaleLowerCase())){showStatus("A category with that name already exists at the destination level.",true);return;}
 let insertionIndex=targetPath[targetPath.length-1]+(position==="after"?1:0);
 const sameList=sourceList===destinationList;
 if(sameList&&sourceIndex<insertionIndex)insertionIndex--;
 if(sameList&&sourceIndex===insertionIndex)return;
 sourceList.splice(sourceIndex,1);
 destinationList.splice(Math.max(0,Math.min(insertionIndex,destinationList.length)),0,category);
 activePromptType=destType;selectedCategory=null;selectedTagGroups=false;selectedGroup=null;selectedGroupCategory=category;
 expandGroupCategoryBranch(category,destType);
 await saveDictionary();
 showStatus(`Reordered "${category.name}" successfully.`);
}
async function moveTagGroup(group,sourceCategory,targetCategory,insertIndex,destType,sourceType=destType){
 if(!group||!sourceCategory||!targetCategory||sourceType!==destType)return;
 if(isGroupParentCategory(targetCategory)){showStatus(`"${targetCategory.name}" is a parent folder and cannot directly contain Tag Groups.`,true);return;}
 const sourceGroups=sourceCategory.tag_groups||(sourceCategory.tag_groups=[]);
 const fromIndex=sourceGroups.findIndex(item=>item===group||item.id===group.id);
 if(fromIndex<0)return;
 const destGroups=targetCategory.tag_groups||(targetCategory.tag_groups=[]);
 if(sourceCategory!==targetCategory&&destGroups.some(item=>item!==group&&item.name.toLocaleLowerCase()===group.name.toLocaleLowerCase())){
  showStatus(`A Tag Group named "${group.name}" already exists in "${targetCategory.name}".`,true);return;
 }
 let nextIndex=insertIndex===null||insertIndex===undefined?destGroups.length:insertIndex;
 const sameCategory=sourceCategory===targetCategory;
 if(sameCategory&&fromIndex<nextIndex)nextIndex--;
 nextIndex=Math.max(0,Math.min(nextIndex,sameCategory?sourceGroups.length-1:destGroups.length));
 if(sameCategory&&fromIndex===nextIndex)return;
 const [moved]=sourceGroups.splice(fromIndex,1);
 destGroups.splice(nextIndex,0,moved);
 activePromptType=destType;selectedCategory=null;selectedTagGroups=false;selectedGroupCategory=targetCategory;selectedGroup=moved;
 expandGroupCategoryBranch(targetCategory,destType);
 await saveDictionary();
 showStatus(sameCategory?`Reordered "${moved.name}" within "${targetCategory.name}".`:`Moved "${moved.name}" to "${targetCategory.name}".`);
}
function addTagGroup(targetCategory=selectedGroupCategory){
 if(activePromptType===null)return;
 const category=targetCategory||(selectedGroup?findGroupLocation(selectedGroup)?.category:null);
 if(!category){showStatus("Select or create a leaf category under Tag Groups first.",true);return;}
 if(isGroupParentCategory(category)){showStatus(`"${category.name}" is a parent folder. Only leaf categories can contain Tag Groups.`,true);return;}
 const groups=category.tag_groups||(category.tag_groups=[]);
 showInputDialog(`Create tag group in "${category.name}"`,"","Enter group name...","Create",async value=>{
  const name=value.trim().replace(/\s+/g," ");
  if(!name){showStatus("Group name cannot be empty.",true);return;}
  if(groups.some(group=>group.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A group with this name already exists in this category.",true);return;}
  const group={id:globalThis.crypto?.randomUUID?.()||`group-${Date.now()}-${Math.random().toString(16).slice(2)}`,name,description:"",tag_ids:[]};
  groups.push(group);
  selectedGroup=group;selectedGroupCategory=category;selectedCategory=null;selectedTagGroups=false;
  expandGroupCategoryBranch(category,activePromptType);
  await saveDictionary();
 });
}
function renameTagGroup(){
 const group=selectedGroup;if(!group)return;
 const loc=findGroupLocation(group),siblings=loc?.category?.tag_groups||[];
 showInputDialog("Rename tag group",group.name,"Enter new group name...","Save",async value=>{
  const name=value.trim().replace(/\s+/g," ");
  if(!name){showStatus("Group name cannot be empty.",true);return;}
  if(siblings.some(item=>item!==group&&item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A group with this name already exists in this category.",true);return;}
  group.name=name;await saveDictionary();
 });
}
function deleteTagGroup(){
 const group=selectedGroup;if(!group)return;
 const loc=findGroupLocation(group);if(!loc)return;
 showConfirmDialog("Delete tag group?",`Delete the group "${group.name}"? Original tags will not be deleted.`,"Delete",async()=>{
  const groups=loc.category.tag_groups||[];
  const index=groups.findIndex(item=>item===group||item.id===group.id);
  if(index>=0)groups.splice(index,1);
  selectedGroup=null;selectedGroupCategory=loc.category;selectedTagGroups=false;
  await saveDictionary();
 });
}
function editTagGroupDescription(group=selectedGroup){
 if(!group)return;
 showTextareaDialog(`Description for "${group.name}"`,typeof group.description==="string"?group.description:"","Enter a short description for this Tag Group...","Save",async value=>{
  group.description=value.trim();
  await saveDictionary();
 });
}
function assignTagsToGroups(tags){
 const uniqueTags=[...new Map((tags||[]).filter(Boolean).map(tag=>[tag.id,tag])).values()];
 if(!uniqueTags.length||activePromptType===null)return;
 const typeIndex=activePromptType,rootCats=getGroupCategories(typeIndex),allEntries=getAllTagGroups(typeIndex);
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-import-destination-dialog");
 const heading=el("div","tm-dialog-title","ASSIGN SELECTED TAGS TO GROUPS");
 const help=el("div","tm-dialog-message",`Choose Tag Groups to add the ${uniqueTags.length} selected tags to. Existing memberships in other groups will be preserved.`);
 const list=el("div","tm-import-destination-tree"),actions=el("div","tm-dialog-actions");
 const selectedGroupIds=new Set();
 const leafCategories=[];
 if(!rootCats.length){
  list.appendChild(el("div","tm-empty","No Tag Group categories yet. Create a category or leaf group first."));
 }else{
  const walkTree=(cats,depth=0)=>{
   (cats||[]).forEach(cat=>{
    const isParent=isGroupParentCategory(cat);
    if(isParent){
     const folderRow=el("div","tm-assign-folder-row",`📁 ${cat.name}`);
     folderRow.style.paddingLeft=`${8+depth*16}px`;
     list.appendChild(folderRow);
     walkTree(cat.categories||[],depth+1);
    }else{
     leafCategories.push(cat);
     const leafHeader=el("div","tm-assign-leaf-header",`📂 ${cat.name}`);
     leafHeader.style.paddingLeft=`${8+depth*16}px`;
     list.appendChild(leafHeader);
     const groups=cat.tag_groups||[];
     if(!groups.length){
      const empty=el("div","tm-assign-empty-leaf","No Tag Groups in this leaf yet.");
      empty.style.paddingLeft=`${24+depth*16}px`;
      list.appendChild(empty);
     }else{
      groups.forEach(group=>{
       const row=el("label","tm-move-destination-row");
       row.style.paddingLeft=`${24+depth*16}px`;
       const checkbox=el("input");checkbox.type="checkbox";
       checkbox.checked=uniqueTags.every(tag=>(group.tag_ids||[]).includes(tag.id));
       checkbox.indeterminate=!checkbox.checked&&uniqueTags.some(tag=>(group.tag_ids||[]).includes(tag.id));
       if(checkbox.checked)selectedGroupIds.add(group.id);
       checkbox.addEventListener("change",()=>checkbox.checked?selectedGroupIds.add(group.id):selectedGroupIds.delete(group.id));
       row.append(checkbox,el("span","",group.name));
       list.appendChild(row);
      });
     }
    }
   });
  };
  walkTree(rootCats);
 }
 actions.appendChild(button("Cancel",()=>backdrop.remove()));
 if(allEntries.length){
  actions.appendChild(button("Save",async()=>{
   allEntries.forEach(({group})=>{
    if(!selectedGroupIds.has(group.id))return;
    const ids=group.tag_ids||(group.tag_ids=[]);
    uniqueTags.forEach(tag=>{if(!ids.includes(tag.id))ids.push(tag.id);});
   });
   backdrop.remove();
   const saved=await saveDictionary();
   if(saved)showStatus(`Added ${uniqueTags.length} tags to the selected groups. Existing group memberships were preserved.`);
  },"tm-primary"));
 }
 if(leafCategories.length){
  actions.appendChild(button("Create group",()=>{
   const targetLeaf=selectedGroupCategory&&isGroupLeafCategory(selectedGroupCategory)?selectedGroupCategory:leafCategories[0];
   backdrop.remove();
   showInputDialog(`Create tag group in "${targetLeaf.name}"`,"","Enter group name...","Create",async value=>{
    const name=value.trim().replace(/\s+/g," ");
    if(!name){showStatus("Group name cannot be empty.",true);return;}
    const groups=targetLeaf.tag_groups||(targetLeaf.tag_groups=[]);
    if(groups.some(g=>g.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A group with this name already exists in this category.",true);return;}
    const group={id:globalThis.crypto?.randomUUID?.()||`group-${Date.now()}-${Math.random().toString(16).slice(2)}`,name,description:"",tag_ids:uniqueTags.map(tag=>tag.id)};
    groups.push(group);
    selectedGroup=group;selectedGroupCategory=targetLeaf;selectedCategory=null;selectedTagGroups=false;
    expandGroupCategoryBranch(targetLeaf,typeIndex);
    await saveDictionary();
   });
  }));
 }
 dialog.append(heading,help,list,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function removeTagFromGroup(group,tag){
 if(!group||!tag)return;
 group.tag_ids=(group.tag_ids||[]).filter(id=>id!==tag.id);saveDictionary();
}

function findTagByText(value,typeIndex=activePromptType){
 const key=String(value||"").trim().toLocaleLowerCase();let found=null;
 if(!key)return null;
 walkCategories(getCategories(typeIndex),category=>{
  if(found||isFavoritesCategory(category))return;
  found=(category.tags||[]).find(tag=>tagText(tag).trim().toLocaleLowerCase()===key)||null;
 });
 return found;
}
function getCategoryChoices(typeIndex=activePromptType){
 const choices=[];
 walkCategories(getCategories(typeIndex),(category,path)=>{
  if(isFavoritesCategory(category))return;
  const trail=path.map((_,i)=>getCategoryAtPath(path.slice(0,i+1),typeIndex)?.name).filter(Boolean).join(" › ");
  choices.push({category,label:trail});
 });
 return choices;
}
function openTagGroupQuickSelect(){
 if(activePromptType===null){showStatus("Open Positive Prompts or Negative Prompts first.",true);return;}
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-dialog");
 const heading=el("div","tm-dialog-title","TAG GROUP QUICK SELECT"),help=el("div","tm-dialog-message","Load a list of tag names from a text file or your clipboard. Existing dictionary tags will be found automatically.");
 const actions=el("div","tm-dialog-actions");
 actions.appendChild(button("Cancel",()=>backdrop.remove()));
 actions.appendChild(button("Load from text file",()=>{backdrop.remove();openTagGroupQuickSelectFile();},"tm-primary"));
 actions.appendChild(button("Load from clipboard",async()=>{backdrop.remove();await openTagGroupQuickSelectClipboard();},"tm-primary"));
 dialog.append(heading,help,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function openTagGroupQuickSelectFile(){
 const picker=el("input");picker.type="file";picker.accept=".txt,text/plain";picker.style.display="none";document.body.appendChild(picker);
 picker.addEventListener("change",async()=>{
  const file=picker.files?.[0];if(!file){picker.remove();return;}
  try{startTagGroupQuickSelect(file.name,await file.text());}
  catch(error){console.error("[TAG_MANAGER] Tag group quick-select file failed:",error);showStatus(`Could not read file: ${error.message}`,true);}
  picker.remove();
 },{once:true});picker.click();
}
async function openTagGroupQuickSelectClipboard(){
 try{
  if(!navigator.clipboard?.readText)throw Error("Clipboard reading is not available in this browser context.");
  const text=await navigator.clipboard.readText();if(!text.trim()){showStatus("The clipboard is empty.",true);return;}
  startTagGroupQuickSelect("Clipboard",text);
 }catch(error){console.error("[TAG_MANAGER] Tag group quick-select clipboard failed:",error);showStatus(`Could not read clipboard: ${error.message}. You may need to allow clipboard access.`,true);}
}
function startTagGroupQuickSelect(sourceName,text){
 const tags=cleanImportedTags(text);if(!tags.length){showStatus("No valid tag names were found in this list.",true);return;}
 showTagGroupQuickSelectPreview(sourceName,tags);
}
function showTagGroupQuickSelectPreview(sourceName,tagNames){
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-import-dialog");
 const heading=el("div","tm-dialog-title","TAG GROUP QUICK SELECT"),source=el("div","tm-import-filename",sourceName);
 const description=el("div","tm-dialog-message"),preview=el("div","tm-import-preview"),actions=el("div","tm-import-footer");
 const missingSelections=new Map(),ignoredNames=new Set(),typeIndex=activePromptType;
 const workingNames=[...tagNames];
 // Treat Ignore as the actual default selection, not merely a visual dropdown value.
 workingNames.forEach(name=>{if(!findTagByText(name,typeIndex))ignoredNames.add(name);});

 // Cascading destination state:
 // choicesPerLevel[level] = { mode: "" | "__new__" | "__existing__" | "cat:<idx>" | "group:<id>", newName: "" }
 const cascadeState=[];
 const ensureLevel=(level,defaultMode="")=>{
  if(!cascadeState[level])cascadeState[level]={mode:defaultMode,newName:""};
  return cascadeState[level];
 };
 const truncateLevelsFrom=(level)=>{cascadeState.length=level+1;};

 function render(){
  preview.replaceChildren();const choices=getCategoryChoices(typeIndex);
  const existing=workingNames.map(name=>({name,tag:findTagByText(name,typeIndex),ignored:ignoredNames.has(name)}));
  const missing=existing.filter(item=>!item.tag&&!item.ignored);
  const ignoredCount=existing.filter(item=>item.ignored).length;
  description.textContent=`${existing.length-missing.length-ignoredCount} tags found in your dictionary; ${missing.length} missing to add; ${ignoredCount} ignored.`;
  existing.forEach(item=>{
   const row=el("div","tm-import-preview-row");
   const state=el("span","tm-import-preview-tag",item.tag?"✓  Saved in dictionary":item.ignored?"↷  Ignored: "+item.name:"＋  Missing: "+item.name);
   state.style.color=item.tag?"#a8dca8":item.ignored?"#999":"#ffd18a";row.appendChild(state);
   if(!item.tag){
    const select=el("select","tm-quick-select-category");select.appendChild(new Option("Ignore","__ignore__"));
    select.appendChild(new Option("Choose a category...",""));
    choices.forEach(choice=>select.appendChild(new Option(choice.label,choice.label)));
    const selectedLabel=ignoredNames.has(item.name)?"__ignore__":missingSelections.get(item.name)||"__ignore__";select.value=selectedLabel;
    select.addEventListener("change",()=>{
     if(select.value==="__ignore__"){ignoredNames.add(item.name);missingSelections.delete(item.name);}
     else{ignoredNames.delete(item.name);if(select.value)missingSelections.set(item.name,select.value);else missingSelections.delete(item.name);}
     render();
    });
    row.appendChild(select);
   }else{
    const location=findTagLocation(item.tag,typeIndex),trail=location?getCategoryNamePath(location.category,typeIndex)?.join(" › "):"";
    row.appendChild(el("span","tm-import-count",trail||"Already saved"));
   }
   preview.appendChild(row);
  });
  actions.replaceChildren();
  actions.appendChild(button("Close",()=>backdrop.remove()));
  if(missing.length){
   const add=button("Add selected missing tags",async()=>{
    const unassigned=missing.filter(item=>!missingSelections.has(item.name));
    if(unassigned.length){showStatus(`Choose a category or Ignore for each missing tag. ${unassigned.length} still need a choice.`,true);return;}
    const snapshot=JSON.stringify(dictionary);
    missing.forEach(item=>{
     const choice=choices.find(entry=>entry.label===missingSelections.get(item.name));
     if(choice)choice.category.tags.push(createTag(item.name));
    });
    const saved=await saveDictionary();
    if(!saved){dictionary=JSON.parse(snapshot);renderPanel();render();return;}
    render();showStatus(`Added ${missing.length} tags to your dictionary. Ignored tags were skipped.`);
   },"tm-primary");
   add.disabled=!missing.length;actions.appendChild(add);
  }else{
   const cascadeBox=el("div","tm-quick-select-cascade");
   const rootCats=getGroupCategories(typeIndex);
   let targetLeaf=null,targetGroupId=null,pendingChain=[];

   const renderLevel=(cats,parentCat,level)=>{
    const isLeafParent=Boolean(parentCat&&isGroupLeafCategory(parentCat));
    const hasGroups=Boolean(parentCat&&(parentCat.tag_groups||[]).length>0);
    const state=ensureLevel(level,cats.length===0&&!isLeafParent?"__new__":"");
    const row=el("div","tm-quick-select-group-row");
    const select=el("select","tm-quick-select-group");

    if(isLeafParent){
     select.appendChild(new Option(`Choose Tag Group or action in "${parentCat.name}"...`,""));
     select.appendChild(new Option("+ Create new Tag Group...","__new_group__"));
     if(!hasGroups){
      select.appendChild(new Option(`+ Create new subcategory in "${parentCat.name}"...`,"__new__"));
     }
     (parentCat.tag_groups||[]).forEach(g=>select.appendChild(new Option(`Group: ${g.name}`,`group:${g.id}`)));
    }else{
     select.appendChild(new Option(parentCat?`Choose in "${parentCat.name}"...`:"Choose Tag Group destination...",""));
     select.appendChild(new Option(parentCat?"+ Create new subcategory...":"+ Create new category...","__new__"));
     cats.forEach((c,idx)=>{
      const label=isGroupParentCategory(c)?`📁 ${c.name}`:`📂 ${c.name} (${(c.tag_groups||[]).length} groups)`;
      select.appendChild(new Option(label,`cat:${idx}`));
     });
    }

    const validValues=new Set([...select.options].map(o=>o.value));
    if(!validValues.has(state.mode))state.mode=cats.length===0&&!isLeafParent?"__new__":"";
    select.value=state.mode;

    select.addEventListener("change",()=>{
     state.mode=select.value;
     state.newName="";
     truncateLevelsFrom(level);
     render();
    });
    row.appendChild(select);

    if(state.mode==="__new__"||state.mode==="__new_group__"){
     const input=el("input","tm-quick-select-group-name");
     input.placeholder=state.mode==="__new_group__"?"New Tag Group name...":(parentCat?"New subcategory name...":"New category name...");
     input.value=state.newName||"";
     input.addEventListener("input",()=>{state.newName=input.value;});
     row.appendChild(input);
    }
    cascadeBox.appendChild(row);

    if(state.mode==="__new_group__"){
     targetLeaf=parentCat;
     targetGroupId="__new_group__";
     pendingChain.push({kind:"group",parent:parentCat,level});
    }else if(state.mode.startsWith("group:")){
     targetLeaf=parentCat;
     targetGroupId=state.mode.slice(6);
    }else if(state.mode==="__new__"){
     pendingChain.push({kind:"cat",parent:parentCat,level});
     const subState=ensureLevel(level+1,"__new_group__");
     subState.mode="__new_group__";
     const grpRow=el("div","tm-quick-select-group-row");
     const grpSelect=el("select","tm-quick-select-group");
     grpSelect.appendChild(new Option("+ Create new Tag Group in this new category...","__new_group__"));
     grpSelect.appendChild(new Option("+ Create another nested subcategory...","__new__"));
     const nextValid=new Set([...grpSelect.options].map(o=>o.value));
     if(!nextValid.has(subState.mode))subState.mode="__new_group__";
     grpSelect.value=subState.mode;
     const grpInput=el("input","tm-quick-select-group-name");
     grpInput.placeholder="New Tag Group name...";
     grpInput.value=subState.newName||"";
     grpInput.addEventListener("input",()=>{subState.newName=grpInput.value;});
     grpRow.append(grpSelect,grpInput);
     cascadeBox.appendChild(grpRow);
     targetLeaf="__pending__";
     targetGroupId="__new_group__";
     pendingChain.push({kind:"group",parent:null,level:level+1});
    }else if(state.mode.startsWith("cat:")){
     const idx=Number(state.mode.slice(4));
     const chosen=cats[idx];
     if(chosen){
      renderLevel(chosen.categories||[],chosen,level+1);
     }
    }
   };

   renderLevel(rootCats,null,0);
   if(!targetLeaf){
    cascadeBox.appendChild(el("div","tm-quick-select-leaf-note","Navigate down to a leaf category or create a new category before saving the Tag Group."));
   }
   preview.appendChild(cascadeBox);

   actions.appendChild(button("Add all tags to group",async()=>{
    const includedNames=workingNames.filter(name=>!ignoredNames.has(name));
    const orderedTags=includedNames.map(name=>findTagByText(name,typeIndex)).filter(Boolean);
    if(!orderedTags.length){showStatus("All tags are ignored. Choose at least one tag to add to the group.",true);return;}
    if(orderedTags.length!==includedNames.length){showStatus("Some tags could not be found. Please review the list again.",true);render();return;}
    if(!targetLeaf){showStatus("Navigate to a leaf category or create a new category first.",true);return;}

    const snapshot=JSON.stringify(dictionary);
    let destinationLeaf=targetLeaf==="__pending__"?null:targetLeaf;
    const catStep=pendingChain.find(step=>step.kind==="cat");
    if(catStep){
     const catName=(cascadeState[catStep.level]?.newName||"").trim().replace(/\s+/g," ");
     if(!catName){showStatus("Enter a name for the new category.",true);return;}
     const siblings=catStep.parent?(catStep.parent.categories||(catStep.parent.categories=[])):getGroupCategories(typeIndex);
     if(siblings.some(c=>c.name.toLocaleLowerCase()===catName.toLocaleLowerCase())){
      showStatus(`A category named "${catName}" already exists here. Select it from the menu instead.`,true);return;
     }
     const newCat={name:catName,tag_groups:[],categories:[]};
     siblings.push(newCat);
     destinationLeaf=newCat;
    }

    if(!destinationLeaf||isGroupParentCategory(destinationLeaf)){
     dictionary=JSON.parse(snapshot);
     showStatus("Only leaf categories can contain Tag Groups.",true);return;
    }

    let group;
    const groups=destinationLeaf.tag_groups||(destinationLeaf.tag_groups=[]);
    if(targetGroupId==="__new_group__"){
     const grpStep=pendingChain.find(step=>step.kind==="group");
     const grpName=(cascadeState[grpStep?.level]?.newName||"").trim().replace(/\s+/g," ");
     if(!grpName){dictionary=JSON.parse(snapshot);showStatus("Enter a name for the new Tag Group.",true);return;}
     if(groups.some(g=>g.name.toLocaleLowerCase()===grpName.toLocaleLowerCase())){
      dictionary=JSON.parse(snapshot);
      showStatus(`A Tag Group named "${grpName}" already exists in "${destinationLeaf.name}".`,true);return;
     }
     group={id:globalThis.crypto?.randomUUID?.()||`group-${Date.now()}-${Math.random().toString(16).slice(2)}`,name:grpName,description:"",tag_ids:[]};
     groups.push(group);
    }else{
     group=groups.find(g=>g.id===targetGroupId);
    }

    if(!group){dictionary=JSON.parse(snapshot);showStatus("Choose a valid Tag Group.",true);return;}
    const before=group.tag_ids.length;
    orderedTags.forEach(tag=>{if(!group.tag_ids.includes(tag.id))group.tag_ids.push(tag.id);});
    const added=group.tag_ids.length-before;
    const saved=await saveDictionary();
    if(saved){
     const loc=findGroupLocation(group.id,typeIndex);
     selectedGroup=loc?.group||null;
     selectedGroupCategory=loc?.category||null;
     selectedCategory=null;selectedTagGroups=false;
     if(loc?.category)expandGroupCategoryBranch(loc.category,typeIndex);
     backdrop.remove();renderPanel();
     showStatus(`Added ${added} tags to "${group.name}".`);
    }else{
     dictionary=JSON.parse(snapshot);renderPanel();render();
    }
   },"tm-primary"));
  }
 }
 dialog.append(heading,source,description,preview,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);render();
}

// --------------------------------------------------
// BATCH TAG IMPORT// --------------------------------------------------
// BATCH TAG IMPORT
// --------------------------------------------------

function cleanImportedTags(text) {
    const cleanedText = text.replace(/^\uFEFF/, "");

    const parts = cleanedText.split(/[,\r\n]+/);

    const tags = [];

    for (const part of parts) {
        const tag = part.replace(/\s+/g, " ").trim();

        if (!tag) continue;

        tags.push(tag);
    }

    return tags;
}


function openBatchImport(){
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-dialog");
 const heading=el("div","tm-dialog-title","IMPORT TAG LIST");
 const help=el("div","tm-dialog-message","Choose where to get the tags from.");
 const actions=el("div","tm-dialog-actions");
 actions.appendChild(button("Cancel",()=>backdrop.remove()));
 actions.appendChild(button("Import from text file",()=>{backdrop.remove();openTextFileImport();},"tm-primary"));
 actions.appendChild(button("Import from clipboard",()=>{backdrop.remove();openClipboardImport();},"tm-primary"));
 dialog.append(heading,help,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function startImportWithText(sourceName,text){
 const tags=cleanImportedTags(text);
 if(!tags.length){showStatus("No valid tags were found.",true);return;}
 showImportPreview(sourceName,tags);
}
function openTextFileImport(){
 const picker=document.createElement("input");picker.type="file";picker.accept=".txt,text/plain";picker.style.display="none";document.body.appendChild(picker);
 picker.addEventListener("change",async()=>{
  const file=picker.files?.[0];if(!file){picker.remove();return;}
  try{startImportWithText(file.name,await file.text());}
  catch(error){console.error("[TAG_MANAGER] File import failed:",error);showStatus(`Could not read file: ${error.message}`,true);}
  picker.remove();
 },{once:true});picker.click();
}
async function openClipboardImport(){
 try{
  if(!navigator.clipboard?.readText)throw Error("Clipboard reading is not available in this browser context.");
  const text=await navigator.clipboard.readText();
  if(!text.trim()){showStatus("The clipboard is empty.",true);return;}
  startImportWithText("Clipboard",text);
 }catch(error){console.error("[TAG_MANAGER] Clipboard import failed:",error);showStatus(`Could not read clipboard: ${error.message}. You may need to allow clipboard access.`,true);}
}

function showImportPreview(fileName, importedTags) {
    const panel = overlay.querySelector(".tm-panel");
    const backdrop = el("div", "tm-dialog-backdrop");
    const dialog = el("div", "tm-import-dialog");
    const heading = el("div", "tm-dialog-title", "IMPORT TAG LIST");
    const filename = el("div", "tm-import-filename", fileName);
    const description = el("div", "tm-dialog-message");
    const listHeader = el("div", "tm-import-list-header");
    const selectAllLabel = el("label", "tm-import-select-all");
    const selectAll = el("input");
    selectAll.type = "checkbox";
    const selectAllText = el("span", "", "Select all");
    selectAllLabel.appendChild(selectAll);
    selectAllLabel.appendChild(selectAllText);
    const count = el("div", "tm-import-count");
    const importToButton = button("⇢", openDestinationPicker, "tm-primary tm-import-to");
    importToButton.title = "Import selected tags to...";
    importToButton.setAttribute("aria-label", "Import selected tags to...");
    listHeader.appendChild(selectAllLabel);
    listHeader.appendChild(count);
    listHeader.appendChild(importToButton);

    const preview = el("div", "tm-import-preview");
    const footer = el("div", "tm-import-footer");
    footer.appendChild(button("Close", () => backdrop.remove()));

    let pendingTags = [...importedTags];
    const selected = new Set();

    function updateHeader() {
        description.textContent = `${pendingTags.length} tags remaining. Select one or more tags, then choose where to import them.`;
        count.textContent = `${selected.size} selected / ${pendingTags.length} remaining`;
        selectAll.checked = pendingTags.length > 0 && selected.size === pendingTags.length;
        selectAll.indeterminate = selected.size > 0 && selected.size < pendingTags.length;
        importToButton.disabled = selected.size === 0;
        importToButton.style.opacity = selected.size === 0 ? "0.45" : "1";
        importToButton.style.cursor = selected.size === 0 ? "not-allowed" : "pointer";
    }

    function renderPendingTags() {
        preview.replaceChildren();
        pendingTags.forEach((tag, index) => {
            const row = el("label", "tm-import-preview-row");
            const checkbox = el("input");
            checkbox.type = "checkbox";
            checkbox.checked = selected.has(tag);
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) selected.add(tag);
                else selected.delete(tag);
                updateHeader();
            });
            row.appendChild(checkbox);
            row.appendChild(el("span", "tm-import-preview-tag", tag));
            preview.appendChild(row);
        });
        updateHeader();
    }

    selectAll.addEventListener("change", () => {
        if (selectAll.checked) pendingTags.forEach(tag => selected.add(tag));
        else selected.clear();
        renderPendingTags();
    });


    function openDestinationPicker(){
 if(!selected.size)return;
 const destinationBackdrop=el("div","tm-dialog-backdrop"),destinationDialog=el("div","tm-import-destination-dialog");
 const destinationTitle=el("div","tm-dialog-title","CHOOSE DESTINATION CATEGORY"),destinationHelp=el("div","tm-dialog-message","Positive Prompts and Negative Prompts are library headings, not tag destinations. Select a heading to create a category beneath it, or select an existing category to import tags there.");
 const tree=el("div","tm-import-destination-tree"),nameInput=el("input","tm-import-category-name"),createRow=el("div","tm-import-create-row"),actions=el("div","tm-import-footer");
 nameInput.placeholder="Enter category name...";let selectedLibraryIndex=activePromptType??0,destination=null;const stagedCategories=[];
 function isStagedCategory(category){return stagedCategories.some(item=>item.category===category);}
 function renderCategoryList(items,parent,depth,typeIndex){
  const stagedChildren=stagedCategories.filter(item=>item.typeIndex===typeIndex&&item.parent===parent).map(item=>item.category);
  [...items,...stagedChildren].forEach(category=>{
   if(isFavoritesCategory(category))return;
   const row=el("label","tm-move-destination-row");row.style.paddingLeft=`${8+depth*18}px`;const radio=el("input");radio.type="radio";radio.name="tm-import-destination";
   radio.checked=destination?.typeIndex===typeIndex&&destination.category===category;const staged=isStagedCategory(category);if(staged)row.classList.add("tm-import-staged-category");
   radio.addEventListener("change",()=>{selectedLibraryIndex=typeIndex;destination={typeIndex,category,isNew:staged};renderTree();});
   row.append(radio,el("span","",category.name));tree.appendChild(row);renderCategoryList(category.categories||[],category,depth+1,typeIndex);
  });
 }
 function renderTree(){
  tree.replaceChildren();getPromptTypes().forEach((promptType,typeIndex)=>{
   const libraryLabel=el("label","tm-import-destination-type"),libraryRadio=el("input");libraryRadio.type="radio";libraryRadio.name="tm-import-library";libraryRadio.checked=selectedLibraryIndex===typeIndex;libraryRadio.title="Choose this library as the parent for a new category. Tags cannot be imported directly into the library heading.";libraryLabel.title=libraryRadio.title;
   libraryRadio.addEventListener("change",()=>{selectedLibraryIndex=typeIndex;destination=null;renderTree();});
   libraryLabel.append(libraryRadio,el("span","",promptType.name));tree.appendChild(libraryLabel);renderCategoryList(promptType.categories||[],null,0,typeIndex);
  });
 }
 function createStagedCategory(){
  const name=nameInput.value.trim().replace(/\s+/g," ");if(!name){showStatus("Enter a name for the new category.",true);nameInput.focus();return;}
  const parent=destination?.typeIndex===selectedLibraryIndex?destination.category:null,siblings=parent?(parent.categories||[]):(getPromptTypes()[selectedLibraryIndex]?.categories||[]);
  const stagedSiblings=stagedCategories.filter(item=>item.typeIndex===selectedLibraryIndex&&item.parent===parent);
  if(siblings.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())||stagedSiblings.some(item=>item.category.name.toLocaleLowerCase()===name.toLocaleLowerCase())){showStatus("A category with this name already exists at that level.",true);return;}
  const category={name,tags:[],categories:[]};stagedCategories.push({typeIndex:selectedLibraryIndex,parent,category});destination={typeIndex:selectedLibraryIndex,category,isNew:true};nameInput.value="";renderTree();nameInput.focus();
 }
 const addCategoryButton=button("Add category",createStagedCategory,"tm-primary");nameInput.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();createStagedCategory();}});
 createRow.append(nameInput,addCategoryButton);actions.appendChild(button("Cancel",()=>destinationBackdrop.remove()));
 actions.appendChild(button("Import",async()=>{
  if(!destination){showStatus("Select a destination category first.",true);return;}const stagedToCommit=[];
  if(destination.isNew){let current=destination.category;while(current){const stage=stagedCategories.find(item=>item.category===current);if(!stage)break;stagedToCommit.unshift(stage);current=stage.parent;}}
  for(const stage of stagedToCommit){
   const siblings=stage.parent?(stage.parent.categories||(stage.parent.categories=[])):getCategories(stage.typeIndex);
   if(siblings.some(item=>item!==stage.category&&item.name.toLocaleLowerCase()===stage.category.name.toLocaleLowerCase())){showStatus("A category with this name already exists at the destination.",true);return;}
   if(!siblings.includes(stage.category))siblings.push(stage.category);
  }
  const chosen=pendingTags.filter(tag=>selected.has(tag)),conflictMap=new Map(),added=[];
  chosen.forEach(tag=>{const key=tag.trim().toLocaleLowerCase();if(!conflictMap.has(key)){const locations=findDuplicateTagLocations(tag,destination.typeIndex);if(locations.length)conflictMap.set(key,{text:tag,locations});}});
  const conflicts=[...conflictMap.values()];
  const applyImportChoices=async choices=>{
   const choiceMap=new Map(conflicts.map((item,index)=>[item.text.trim().toLocaleLowerCase(),choices[index]]));
   chosen.forEach(tag=>{
    const key=tag.trim().toLocaleLowerCase(),choice=choiceMap.get(key);
    if(choice==="ignore")return;
    if(choice==="delete")removeAllMatchingTags(tag,destination.typeIndex);
    const targetCollection=destination.category.tags||(destination.category.tags=[]);targetCollection.push(createTag(tag));added.push(tag);
   });
   pendingTags=pendingTags.filter(tag=>!selected.has(tag));selected.clear();activePromptType=destination.typeIndex;selectedCategory=destination.category;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;expandSelectedCategory(destination.category,destination.typeIndex);searchText="";overlay.querySelector(".tm-search").value="";
   destinationBackdrop.remove();renderPendingTags();if(added.length||stagedToCommit.length){await saveDictionary();showStatus(`${added.length} tags imported.`);}if(!pendingTags.length)description.textContent="All tags have been imported.";
  };
  if(conflicts.length)showDuplicateResolution(conflicts,applyImportChoices);else applyImportChoices([]);
 }));
 destinationDialog.append(destinationTitle,destinationHelp,tree,createRow,actions);destinationBackdrop.appendChild(destinationDialog);panel.appendChild(destinationBackdrop);renderTree();
}

dialog.appendChild(heading);
    dialog.appendChild(filename);
    dialog.appendChild(description);
    dialog.appendChild(listHeader);
    dialog.appendChild(preview);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);
    panel.appendChild(backdrop);

    renderPendingTags();
}

// --------------------------------------------------
// TAG LIST
// --------------------------------------------------

function addTagRow(container,tag,categoryName=null){
 const row=el("div","tm-tag-row"),info=el("div","tm-tag-information");info.appendChild(el("div","tm-tag-text",tagText(tag)));if(categoryName)info.appendChild(el("div","tm-tag-category",categoryName));
 const actions=el("div","tm-tag-actions");
 const favorite=button(tag?.favorite?"★":"☆",()=>toggleFavorite(tag),"tm-tag-icon tm-tag-favorite");favorite.title=tag?.favorite?"Remove from Favorites":"Add to Favorites";favorite.setAttribute("aria-label",favorite.title);if(tag?.favorite)favorite.classList.add("tm-is-favorite");
 const edit=button("✎",()=>editTag(tag),"tm-tag-icon");edit.title="Edit tag";edit.setAttribute("aria-label",edit.title);actions.append(favorite,edit);
 const select=el("input","tm-bulk-tag-checkbox");select.type="checkbox";select.checked=selectedBulkTagIds.has(tag.id);select.title="Select tag for bulk actions";select.setAttribute("aria-label",select.title);
 select.addEventListener("change",()=>{if(select.checked)selectedBulkTagIds.add(tag.id);else selectedBulkTagIds.delete(tag.id);renderPanel();});
 row.append(info,actions,select);container.appendChild(row);
}

// RENDER PANEL// --------------------------------------------------
// RENDER PANEL
// --------------------------------------------------

function renderPanel(){
 if(!overlay||!dictionary)return;
 const sidebar=overlay.querySelector(".tm-sidebar"),tagList=overlay.querySelector(".tm-tag-list"),title=overlay.querySelector(".tm-category-title"),actions=overlay.querySelector(".tm-category-actions"),content=overlay.querySelector(".tm-content");
 const existingDescFooter=content.querySelector(".tm-group-description-footer");if(existingDescFooter)existingDescFooter.remove();
 sidebar.replaceChildren();tagList.replaceChildren();actions.replaceChildren();
 const activeType=getActivePromptType();
 if(activeType&&(selectedBulkTagIds.size||(selectedCategory&&!isFavoritesCategory(selectedCategory))||lastTagUndo)){
  const controls=el("div","tm-bulk-controls"),actionGroup=el("div","tm-bulk-actions"),selectedCount=Array.from(selectedBulkTagIds).filter(id=>findTagById(id,activePromptType)).length;
  actionGroup.appendChild(el("span","tm-bulk-count",`${selectedCount} selected`));
  const moveButton=button("⇄",moveSelectedTags,"tm-icon-button tm-bulk-action-icon");moveButton.title="Move selected tags";moveButton.setAttribute("aria-label",moveButton.title);moveButton.disabled=!selectedCount;
  const deleteButton=button("🗑",deleteSelectedTags,"tm-icon-button tm-bulk-action-icon tm-danger");deleteButton.title="Delete selected tags";deleteButton.setAttribute("aria-label",deleteButton.title);deleteButton.disabled=!selectedCount;
  const undoButton=button("↶",undoLastTagAction,"tm-icon-button tm-bulk-action-icon");undoButton.title="Undo last tag move or deletion";undoButton.setAttribute("aria-label",undoButton.title);undoButton.disabled=!lastTagUndo;
  const assignButton=button("O",()=>assignTagsToGroups(Array.from(selectedBulkTagIds).map(id=>findTagById(id,activePromptType)).filter(Boolean)),"tm-icon-button tm-bulk-action-icon tm-bulk-assign");assignButton.title="Assign selected tags to groups";assignButton.setAttribute("aria-label",assignButton.title);assignButton.disabled=!selectedCount;
  actionGroup.append(moveButton,deleteButton,undoButton,assignButton);controls.appendChild(actionGroup);
  if(selectedCategory&&!isFavoritesCategory(selectedCategory)){
   const selectAllLabel=el("label","tm-bulk-select-all"),selectAll=el("input");selectAll.type="checkbox";const currentTags=collectTagsInCategory(selectedCategory);
   selectAll.checked=currentTags.length>0&&currentTags.every(tag=>selectedBulkTagIds.has(tag.id));selectAll.indeterminate=currentTags.some(tag=>selectedBulkTagIds.has(tag.id))&&!selectAll.checked;
   selectAll.addEventListener("change",()=>{currentTags.forEach(tag=>{if(selectAll.checked)selectedBulkTagIds.add(tag.id);else selectedBulkTagIds.delete(tag.id);});renderPanel();});
   selectAllLabel.append(el("span","","Select all"),selectAll);controls.appendChild(selectAllLabel);
  }
  tagList.appendChild(controls);
 }
const renderPromptTree=(promptType,typeIndex)=>{
  const open=activePromptType===typeIndex,root=el("div","tm-prompt-root");
  const rootButton=button(`${open?"▾":"▸"}  ${promptType.name}`,()=>{
   if(activePromptType!==(open?null:typeIndex))selectedBulkTagIds.clear();
   activePromptType=open?null:typeIndex;selectedCategory=null;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;expandedCategories.clear();searchText="";overlay.querySelector(".tm-search").value="";renderPanel();
  },promptType.name==="Positive Prompts"?"tm-prompt-type tm-positive-root":"tm-prompt-type tm-negative-root");
  rootButton.setAttribute("aria-expanded",String(open));root.appendChild(rootButton);
  root.addEventListener("dragover",event=>{if(window.__tmDraggedCategory)event.preventDefault();});
  root.addEventListener("drop",event=>{event.preventDefault();const dragged=window.__tmDraggedCategory;if(dragged)moveCategoryToParent(dragged.category,null,typeIndex,dragged.promptTypeIndex);});
  sidebar.appendChild(root);if(!open)return;
  const renderCategories=(items,parentPath=[],depth=0,indexOffset=0)=>items.forEach((category,index)=>{
   const path=[...parentPath,index+indexOffset],key=categoryPathKey(path),expanded=expandedCategories.has(key),favorites=isFavoritesCategory(category),row=el("div","tm-category-row");
   row.style.paddingLeft=`${depth*13}px`;row.draggable=!favorites;
   if(!favorites){
 row.addEventListener("dragstart",event=>{window.__tmDraggedCategory={category,path,promptTypeIndex:typeIndex};event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("application/x-tm-category",category.name);row.classList.add("tm-dragging");});
 row.addEventListener("dragend",()=>{row.classList.remove("tm-dragging");window.__tmDraggedCategory=null;sidebar.querySelectorAll(".tm-drop-target,.tm-drop-before,.tm-drop-after").forEach(node=>node.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after"));});
 row.addEventListener("dragover",event=>{
  const dragged=window.__tmDraggedCategory;if(!dragged||dragged.category===category)return;if(dragged.promptTypeIndex===typeIndex&&isDescendantPath(path,dragged.path))return;
  event.preventDefault();event.dataTransfer.dropEffect="move";const rect=row.getBoundingClientRect(),ratio=(event.clientY-rect.top)/Math.max(rect.height,1),position=ratio<0.25?"before":ratio>0.75?"after":"inside";
  sidebar.querySelectorAll(".tm-drop-target,.tm-drop-before,.tm-drop-after").forEach(node=>node.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after"));
  row.dataset.dropPosition=position;row.classList.add(position==="inside"?"tm-drop-target":position==="before"?"tm-drop-before":"tm-drop-after");
 });
 row.addEventListener("dragleave",event=>{if(!row.contains(event.relatedTarget)){row.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after");delete row.dataset.dropPosition;}});
 row.addEventListener("drop",event=>{
  event.preventDefault();event.stopPropagation();const position=row.dataset.dropPosition||"inside";row.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after");delete row.dataset.dropPosition;
  const dragged=window.__tmDraggedCategory;if(!dragged)return;if(position==="inside")moveCategoryToParent(dragged.category,category,typeIndex,dragged.promptTypeIndex);else moveCategoryToPosition(dragged.category,category,position,typeIndex,dragged.promptTypeIndex);
 });
}
const toggle=button(expanded?"▾":"▸",()=>{selectedCategory=category;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;expandedCategories.clear();if(!expanded){const selectedPath=findCategoryPath(category,typeIndex);if(selectedPath){for(let i=1;i<=selectedPath.length;i++)expandedCategories.add(categoryPathKey(selectedPath.slice(0,i)));}}renderPanel();},favorites?"tm-tree-toggle tm-favorites-toggle":"tm-tree-toggle");
   toggle.disabled=favorites||!(category.categories||[]).length;toggle.title=favorites?"Favorites":toggle.disabled?"No nested categories":expanded?"Collapse":"Expand";
   const label=favorites?"★ Favorites":category.name,count=favorites?favoriteTagCount(getCategories(typeIndex)):recursiveTagCount(category);
   const categoryButton=button(label,()=>{selectedCategory=category;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;expandSelectedCategory(category,typeIndex);searchText="";overlay.querySelector(".tm-search").value="";renderPanel();},selectedCategory===category?"tm-category-selected":"tm-category-label");
   if(favorites) categoryButton.classList.add("tm-favorites-category");
   else if(selectedCategory===category){categoryButton.style.backgroundColor="#123C73";categoryButton.style.borderColor="#35679E";categoryButton.style.color="#FFFFFF";}
   else if(depth===0){categoryButton.style.backgroundColor="#2165A8";categoryButton.style.borderColor="#3D80BE";categoryButton.style.color="#FFFFFF";}
   else{categoryButton.style.backgroundColor="#6FA8D8";categoryButton.style.borderColor="#8ABCE3";categoryButton.style.color="#102A40";}
   row.append(toggle,categoryButton);sidebar.appendChild(row);
   if(expanded&&!favorites)renderCategories(category.categories||[],path,depth+1);
  });
  const categoryItems=promptType.categories||[];
  const favoritesCategory=categoryItems.find(isFavoritesCategory);
  if(favoritesCategory)renderCategories([favoritesCategory]);

  // Tag Groups hierarchy (collapsed by default, independent expansion per Positive/Negative)
  const totalGroupsCount=getAllTagGroups(typeIndex).length;
  const groupsRootRow=el("div","tm-category-row tm-tag-groups-row");
  groupsRootRow.style.paddingLeft="0";
  const groupsExpanded=tagGroupsRootExpanded[typeIndex]===true;
  const groupsToggle=button(groupsExpanded?"▾":"▸",()=>{
   tagGroupsRootExpanded[typeIndex]=!tagGroupsRootExpanded[typeIndex];
   renderPanel();
  },"tm-tree-toggle tm-tag-groups-toggle");
  groupsToggle.title=groupsExpanded?"Collapse Tag Groups":"Expand Tag Groups";
  const groupsButton=button("Tag Groups",()=>{
   selectedCategory=null;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=true;
   tagGroupsRootExpanded[typeIndex]=true;
   searchText="";overlay.querySelector(".tm-search").value="";renderPanel();
  },selectedTagGroups&&!selectedGroupCategory&&!selectedGroup?"tm-category-selected":"tm-category-label");
  groupsButton.classList.add("tm-tag-groups-category");
  groupsRootRow.addEventListener("dragover",event=>{
   const draggedCat=window.__tmDraggedGroupCategory;
   if(draggedCat&&draggedCat.promptTypeIndex===typeIndex){event.preventDefault();event.dataTransfer.dropEffect="move";groupsRootRow.classList.add("tm-drop-target");}
  });
  groupsRootRow.addEventListener("dragleave",event=>{if(!groupsRootRow.contains(event.relatedTarget))groupsRootRow.classList.remove("tm-drop-target");});
  groupsRootRow.addEventListener("drop",event=>{
   event.preventDefault();event.stopPropagation();groupsRootRow.classList.remove("tm-drop-target");
   const draggedCat=window.__tmDraggedGroupCategory;
   if(draggedCat)moveGroupCategoryToParent(draggedCat.category,null,typeIndex,draggedCat.promptTypeIndex);
  });
  groupsRootRow.append(groupsToggle,groupsButton);sidebar.appendChild(groupsRootRow);

  const clearDndClasses=()=>sidebar.querySelectorAll(".tm-drop-target,.tm-drop-before,.tm-drop-after").forEach(node=>node.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after"));
  const renderGroupCategories=(items,parentPath=[],depth=1)=>items.forEach((category,index)=>{
   const path=[...parentPath,index],key=categoryPathKey(path),expanded=expandedGroupCategoriesByType[typeIndex].has(key);
   const hasChildren=isGroupParentCategory(category),leafGroups=category.tag_groups||[];
   const row=el("div","tm-category-row tm-tag-group-cat-row");
   row.style.paddingLeft=`${depth*13}px`;
   row.draggable=true;
   row.addEventListener("dragstart",event=>{
    event.stopPropagation();
    window.__tmDraggedGroupCategory={category,path,promptTypeIndex:typeIndex};
    window.__tmDraggedTagGroup=null;
    event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("application/x-tm-group-category",category.name);
    row.classList.add("tm-dragging");
   });
   row.addEventListener("dragend",()=>{row.classList.remove("tm-dragging");window.__tmDraggedGroupCategory=null;clearDndClasses();});
   row.addEventListener("dragover",event=>{
    const draggedCat=window.__tmDraggedGroupCategory;
    const draggedGrp=window.__tmDraggedTagGroup;
    if(draggedCat){
     if(draggedCat.category===category||draggedCat.promptTypeIndex!==typeIndex||isDescendantPath(path,draggedCat.path))return;
     event.preventDefault();event.dataTransfer.dropEffect="move";
     const rect=row.getBoundingClientRect(),ratio=(event.clientY-rect.top)/Math.max(rect.height,1);
     const position=ratio<0.25?"before":ratio>0.75?"after":"inside";
     clearDndClasses();
     row.dataset.dropPosition=position;
     row.classList.add(position==="inside"?"tm-drop-target":position==="before"?"tm-drop-before":"tm-drop-after");
    }else if(draggedGrp){
     if(draggedGrp.promptTypeIndex!==typeIndex||hasChildren)return;
     event.preventDefault();event.dataTransfer.dropEffect="move";
     clearDndClasses();
     row.classList.add("tm-drop-target");
    }
   });
   row.addEventListener("dragleave",event=>{if(!row.contains(event.relatedTarget)){row.classList.remove("tm-drop-target","tm-drop-before","tm-drop-after");delete row.dataset.dropPosition;}});
   row.addEventListener("drop",event=>{
    event.preventDefault();event.stopPropagation();
    const position=row.dataset.dropPosition||"inside";
    clearDndClasses();delete row.dataset.dropPosition;
    const draggedCat=window.__tmDraggedGroupCategory;
    const draggedGrp=window.__tmDraggedTagGroup;
    if(draggedCat){
     if(position==="inside")moveGroupCategoryToParent(draggedCat.category,category,typeIndex,draggedCat.promptTypeIndex);
     else moveGroupCategoryToPosition(draggedCat.category,category,position,typeIndex,draggedCat.promptTypeIndex);
    }else if(draggedGrp){
     moveTagGroup(draggedGrp.group,draggedGrp.sourceCategory,category,null,typeIndex,draggedGrp.promptTypeIndex);
    }
   });

   const canExpand=hasChildren||leafGroups.length>0;
   const toggle=button(expanded?"▾":"▸",()=>{
    if(expanded){
     expandGroupCategoryAncestorsOnly(category,typeIndex);
    }else{
     expandGroupCategoryBranch(category,typeIndex);
    }
    selectedCategory=null;selectedGroup=null;selectedTagGroups=false;selectedGroupCategory=category;
    renderPanel();
   },"tm-tree-toggle tm-tag-groups-toggle");
   toggle.disabled=!canExpand;toggle.title=canExpand?(expanded?"Collapse":"Expand"):"Empty category";

   const count=recursiveGroupCount(category);
   const isSelectedCat=selectedGroupCategory===category&&!selectedGroup;
   const catBtn=button(category.name,()=>{
    selectedCategory=null;selectedGroup=null;selectedTagGroups=false;selectedGroupCategory=category;
    expandGroupCategoryBranch(category,typeIndex);
    searchText="";overlay.querySelector(".tm-search").value="";renderPanel();
   },isSelectedCat?"tm-category-selected":"tm-category-label");
   catBtn.classList.add(hasChildren?"tm-tag-group-folder-label":"tm-tag-group-leaf-label");
   row.append(toggle,catBtn);sidebar.appendChild(row);

   if(expanded){
    if(hasChildren){
     renderGroupCategories(category.categories||[],path,depth+1);
    }else{
     leafGroups.forEach((group,gIndex)=>{
      const gRow=el("div","tm-category-row tm-tag-group-tree-row");
      gRow.style.paddingLeft=`${(depth+1)*13}px`;
      gRow.draggable=true;
      gRow.addEventListener("dragstart",event=>{
       event.stopPropagation();
       window.__tmDraggedTagGroup={group,sourceCategory:category,sourceIndex:gIndex,promptTypeIndex:typeIndex};
       window.__tmDraggedGroupCategory=null;
       event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("application/x-tm-tag-group",group.id);
       gRow.classList.add("tm-dragging");
      });
      gRow.addEventListener("dragend",()=>{gRow.classList.remove("tm-dragging");window.__tmDraggedTagGroup=null;clearDndClasses();});
      gRow.addEventListener("dragover",event=>{
       const draggedGrp=window.__tmDraggedTagGroup;
       if(!draggedGrp||draggedGrp.group===group||draggedGrp.promptTypeIndex!==typeIndex)return;
       event.preventDefault();event.dataTransfer.dropEffect="move";
       const rect=gRow.getBoundingClientRect();
       const position=event.clientY<(rect.top+rect.height/2)?"before":"after";
       clearDndClasses();
       gRow.dataset.dropPosition=position;
       gRow.classList.add(position==="before"?"tm-drop-before":"tm-drop-after");
      });
      gRow.addEventListener("dragleave",event=>{if(!gRow.contains(event.relatedTarget)){gRow.classList.remove("tm-drop-before","tm-drop-after");delete gRow.dataset.dropPosition;}});
      gRow.addEventListener("drop",event=>{
       event.preventDefault();event.stopPropagation();
       const position=gRow.dataset.dropPosition||"after";
       clearDndClasses();delete gRow.dataset.dropPosition;
       const draggedGrp=window.__tmDraggedTagGroup;
       if(!draggedGrp)return;
       const insertAt=gIndex+(position==="after"?1:0);
       moveTagGroup(draggedGrp.group,draggedGrp.sourceCategory,category,insertAt,typeIndex,draggedGrp.promptTypeIndex);
      });
      const spacer=el("span","tm-tree-spacer");
      const gBtn=button(group.name,()=>{
       selectedCategory=null;selectedTagGroups=false;selectedGroupCategory=category;selectedGroup=group;
       expandGroupCategoryBranch(category,typeIndex);
       searchText="";overlay.querySelector(".tm-search").value="";renderPanel();
      },selectedGroup?.id===group.id?"tm-category-selected":"tm-category-label");
      gBtn.classList.add("tm-tag-group-tree-label");
      gRow.append(spacer,gBtn);sidebar.appendChild(gRow);
     });
    }
   }
  });
  if(groupsExpanded)renderGroupCategories(getGroupCategories(typeIndex),[],1);

  renderCategories(categoryItems.filter(category=>!isFavoritesCategory(category)),[],0,favoritesCategory?1:0);
 };
 getPromptTypes().forEach(renderPromptTree);
 const quickAdd=overlay.querySelector(".tm-toolbar-add-tag");if(quickAdd)quickAdd.disabled=!activeType||!selectedCategory||isFavoritesCategory(selectedCategory)||selectedGroup||selectedGroupCategory||selectedTagGroups;
 const search=searchText.trim().toLocaleLowerCase();
 if(activeType){
  if(selectedGroup){
   const del=button("🗑",deleteTagGroup,"tm-icon-button tm-danger"),rename=button("✎",renameTagGroup,"tm-icon-button");
   const addGrp = null; // button("+G",()=>addTagGroup(selectedGroupCategory||findGroupLocation(selectedGroup)?.category),"tm-icon-button tm-primary tm-group-add-btn");
   del.title="Delete Tag Group";del.setAttribute("aria-label",del.title);
   rename.title="Rename Tag Group";rename.setAttribute("aria-label",rename.title);
   }else if(selectedGroupCategory){
    const hasChildren=isGroupParentCategory(selectedGroupCategory),hasGroups=(selectedGroupCategory.tag_groups||[]).length>0;
    const del=button("🗑",deleteTagGroupCategory,"tm-icon-button tm-danger");
    const rename=button("✎",renameTagGroupCategory,"tm-icon-button");
    del.title="Delete Tag Group category";del.setAttribute("aria-label",del.title);
    rename.title="Rename Tag Group category";rename.setAttribute("aria-label",rename.title);
    actions.append(del,rename);
    if(!hasGroups){
     const addCat=button("+",addTagGroupCategory,"tm-icon-button tm-primary");
     addCat.title="Add subcategory inside this folder";
     addCat.setAttribute("aria-label",addCat.title);
     actions.append(addCat);
    }
   }else if(selectedTagGroups){
   const add=button("+",addTagGroupCategory,"tm-icon-button tm-primary");
   add.title="Create Tag Group category";add.setAttribute("aria-label",add.title);
   actions.append(add);
  }else{
   const special=isFavoritesCategory(selectedCategory),del=button("🗑",deleteCategory,"tm-icon-button tm-danger"),rename=button("✎",renameCategory,"tm-icon-button"),add=button("+",addCategory,"tm-icon-button tm-primary");
   del.title="Delete category";del.setAttribute("aria-label",del.title);del.disabled=!selectedCategory||special;
   rename.title="Rename category";rename.setAttribute("aria-label",rename.title);rename.disabled=!selectedCategory||special;
   add.title=selectedCategory?"Add category inside selected category":"Add category to this prompt library";add.setAttribute("aria-label",add.title);
   actions.append(del,rename,add);
  }
 }
 if(!activeType){title.textContent="Choose a prompt library";tagList.appendChild(el("div","tm-empty","Open Positive Prompts or Negative Prompts to manage categories and tags."));return;}
 if(search){
  title.textContent=`${activeType.name} — Search results`;const matches=[];
  walkCategories(getCategories(),(category,path)=>{
   if(isFavoritesCategory(category))return;
   (category.tags||[]).forEach(tag=>{if(tagText(tag).toLocaleLowerCase().includes(search)||category.name.toLocaleLowerCase().includes(search)){
    const trail=path.map((_,i)=>getCategoryAtPath(path.slice(0,i+1))?.name).filter(Boolean).join(" › ");matches.push({tag,trail});
   }});
  });
  if(!matches.length)tagList.appendChild(el("div","tm-empty","No matching tags found."));matches.forEach(item=>addTagRow(tagList,item.tag,item.trail));return;
 }
 if(selectedTagGroups){
  title.textContent=`Tag Groups (${totalGroupsCount} groups)`;
  tagList.appendChild(el("div","tm-empty","Select a category on the left, or create a new Tag Group category using the + button."));
  return;
 }
 if(selectedGroup){
  title.textContent=`${selectedGroup.name} (${groupTags(selectedGroup).length} tags)`;
  const tags=groupTags(selectedGroup);
  if(!tags.length)tagList.appendChild(el("div","tm-empty","This group is empty. Select tags and use Assign to Groups in the bulk-action toolbar."));
  const chips=el("div","tm-group-chips");let draggedGroupTagId=null,dropAfter=false;
  tags.forEach(tag=>{
   const chip=el("div","tm-group-chip"),label=el("span","tm-group-chip-text",tagText(tag));
   chip.draggable=true;chip.title="Drag to reorder within this group";
   chip.addEventListener("dragstart",event=>{draggedGroupTagId=tag.id;event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",tag.id);chip.classList.add("tm-group-chip-dragging");});
   chip.addEventListener("dragend",()=>{draggedGroupTagId=null;chip.classList.remove("tm-group-chip-dragging");chips.querySelectorAll(".tm-group-chip-drag-over").forEach(node=>node.classList.remove("tm-group-chip-drag-over"));});
   chip.addEventListener("dragover",event=>{
    if(!draggedGroupTagId||draggedGroupTagId===tag.id)return;
    event.preventDefault();event.dataTransfer.dropEffect="move";
    const rect=chip.getBoundingClientRect();dropAfter=event.clientX>rect.left+rect.width/2;
    chip.classList.add("tm-group-chip-drag-over");
   });
   chip.addEventListener("dragleave",()=>chip.classList.remove("tm-group-chip-drag-over"));
   chip.addEventListener("drop",async event=>{
    event.preventDefault();chip.classList.remove("tm-group-chip-drag-over");if(!draggedGroupTagId||draggedGroupTagId===tag.id)return;
    const ids=selectedGroup.tag_ids||[],from=ids.indexOf(draggedGroupTagId),targetIndex=ids.indexOf(tag.id);if(from<0||targetIndex<0)return;
    let insertAt=targetIndex+(dropAfter?1:0);if(from<insertAt)insertAt--;
    if(from===insertAt)return;
    const snapshot=JSON.stringify(dictionary),[moved]=ids.splice(from,1);ids.splice(insertAt,0,moved);draggedGroupTagId=null;dropAfter=false;
    const saved=await saveDictionary();if(!saved){dictionary=JSON.parse(snapshot);renderPanel();}else showStatus("Tag order updated within this group.");
   });
   const remove=button("×",()=>removeTagFromGroup(selectedGroup,tag),"tm-group-chip-remove");remove.title="Remove from this group";remove.setAttribute("aria-label",remove.title);
   chip.append(label,remove);chips.appendChild(chip);
  });
  tagList.appendChild(chips);
  const descFooter=el("div","tm-group-description-footer");
  const rawDesc=typeof selectedGroup.description==="string"?selectedGroup.description.trim():"";
  const descText=el("div",rawDesc?"tm-group-description-text":"tm-group-description-text tm-group-description-empty",rawDesc||"No description yet.");
  if(rawDesc)descText.title=rawDesc;
  const descActions=el("div","tm-group-description-actions");
  const editDesc=button("✎",()=>editTagGroupDescription(selectedGroup),"tm-tag-icon tm-group-description-edit");
  editDesc.title="Edit description";editDesc.setAttribute("aria-label",editDesc.title);
  descActions.appendChild(editDesc);
  descFooter.append(descText,descActions);
  content.appendChild(descFooter);
  return;
 }
 if(selectedGroupCategory){
  const trail=getGroupCategoryNamePath(selectedGroupCategory)?.join(" › ")||selectedGroupCategory.name;
  title.textContent=`${trail} (${recursiveGroupCount(selectedGroupCategory)} groups)`;
  if(isGroupParentCategory(selectedGroupCategory)){
   tagList.appendChild(el("div","tm-empty","Organizational folder. Select a subcategory on the left, or use + to add a subcategory."));
  }else if((selectedGroupCategory.tag_groups||[]).length){
   tagList.appendChild(el("div","tm-empty","Select a Tag Group on the left to view its tags and description, or use +G to create another Tag Group here."));
  }else{
   tagList.appendChild(el("div","tm-empty","Empty leaf category. Use +G to create a Tag Group here, or + to add a subcategory."));
  }
  return;
 }
 if(!selectedCategory){title.textContent=activeType.name;tagList.appendChild(el("div","tm-empty","Select a category to view its tags."));return;}
 if(isFavoritesCategory(selectedCategory)){
  title.textContent=`★ Favorites (${collectFavoriteTags().length} tags)`;const favorites=collectFavoriteTags();
  if(!favorites.length)tagList.appendChild(el("div","tm-empty","No favorites yet. Click the star beside any tag to add it here."));
  favorites.forEach(item=>{const trail=item.path.map((_,i)=>getCategoryAtPath(item.path.slice(0,i+1))?.name).filter(Boolean).join(" › ");addTagRow(tagList,item.tag,trail);});return;
 }
 title.textContent=`${selectedCategory.name} (${recursiveTagCount(selectedCategory)} tags)`;const tags=selectedCategory.tags||[];
 if(!tags.length)tagList.appendChild(el("div","tm-empty","No tags in this category yet. Use + Add tag to add one."));
 tags.forEach(tag=>addTagRow(tagList,tag));
}

// --------------------------------------------------
// PANEL CREATION
// --------------------------------------------------

function findDuplicateTagLocations(value,typeIndex=activePromptType){
 const key=String(value||"").trim().toLocaleLowerCase(),found=[];
 if(typeIndex===null||!key)return found;
 walkCategories(getCategories(typeIndex),(category,path)=>{
  if(isFavoritesCategory(category))return;
  (category.tags||[]).forEach(tag=>{if(tagText(tag).trim().toLocaleLowerCase()===key)found.push({tag,category,path,names:getCategoryNamePath(category,typeIndex)||[]});});
 });
 return found;
}
function removeAllMatchingTags(value,typeIndex){
 const key=String(value||"").trim().toLocaleLowerCase(),removedIds=new Set();
 walkCategories(getCategories(typeIndex),category=>{
  if(isFavoritesCategory(category))return;
  category.tags=(category.tags||[]).filter(tag=>{if(tagText(tag).trim().toLocaleLowerCase()===key){if(tag?.id)removedIds.add(tag.id);return false;}return true;});
 });
 getTagGroups(typeIndex).forEach(group=>group.tag_ids=(group.tag_ids||[]).filter(id=>!removedIds.has(id)));
}
function showDuplicateResolution(conflicts,callback){
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-import-dialog"),heading=el("div","tm-dialog-title","DUPLICATE TAGS FOUND"),help=el("div","tm-dialog-message","Choose how to handle each tag. Existing locations are listed below."),list=el("div","tm-import-preview"),actions=el("div","tm-dialog-actions");
 const selects=[];
 conflicts.forEach((conflict,index)=>{
  const card=el("div","tm-import-preview-row");card.style.display="block";card.style.cursor="default";
  card.appendChild(el("div","tm-import-preview-tag",conflict.text));
  conflict.locations.forEach(location=>card.appendChild(el("div","tm-duplicate-location",location.names.join(" / "))));
  const select=el("select","tm-import-select");select.style.marginTop="6px";select.style.width="100%";
  [["keep","Keep both"],["delete","Delete original and place in new category"],["ignore","Ignore import and keep original location"]].forEach(([value,label])=>{const option=el("option","",label);option.value=value;select.appendChild(option);});
  selects.push(select);card.appendChild(select);list.appendChild(card);
 });
 actions.appendChild(button("Cancel",()=>backdrop.remove()));actions.appendChild(button("Apply",()=>{const choices=selects.map(item=>item.value);backdrop.remove();callback(choices);},"tm-primary"));
 dialog.append(heading,help,list,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function showBackupChoiceDialog(message,callback){
 const panel=overlay.querySelector(".tm-panel"),backdrop=el("div","tm-dialog-backdrop"),dialog=el("div","tm-dialog"),description=el("div","tm-dialog-message",message),actions=el("div","tm-dialog-actions");
 actions.style.flexWrap="wrap";
 actions.appendChild(button("Cancel",()=>{backdrop.remove();callback("cancel");}));
 actions.appendChild(button("Merge Data",()=>{backdrop.remove();callback("merge");},"tm-primary"));
 actions.appendChild(button("Replace Data",()=>{backdrop.remove();callback("replace");},"tm-primary"));
 dialog.append(description,actions);backdrop.appendChild(dialog);panel.appendChild(backdrop);
}
function resetDictionarySelection(){
 lastTagUndo=null;activePromptType=null;selectedCategory=null;selectedGroupCategory=null;selectedGroup=null;selectedTagGroups=false;selectedBulkTagIds.clear();expandedCategories.clear();tagGroupsRootExpanded=[false,false];expandedGroupCategoriesByType=[new Set(),new Set()];searchText="";
 const search=overlay.querySelector(".tm-search");if(search)search.value="";
}
function mergeBackupDictionary(data){
 const incoming=JSON.parse(JSON.stringify(data)),working=JSON.parse(JSON.stringify(dictionary)),conflicts=[],pending=[];
 const findOrCreateCategory=(targetList,incomingCategory,path,typeIndex)=>{
  let target=targetList.find(item=>item.name.trim().toLocaleLowerCase()===incomingCategory.name.trim().toLocaleLowerCase());
  if(!target){target={name:incomingCategory.name,tags:[],categories:[]};targetList.push(target);}
  const fullPath=[...path,target.name];
  (incomingCategory.tags||[]).forEach(tag=>{
   const locations=findDuplicateTagLocationsInDictionary(tag.text,working.prompt_types[typeIndex]);
   const clone={id:globalThis.crypto?.randomUUID?.()||`tag-${Date.now()}-${Math.random().toString(16).slice(2)}`,text:tag.text,favorite:tag.favorite===true};
   const item={tag,clone,target,typeIndex,locations};pending.push(item);
   if(locations.length)conflicts.push({text:tag.text,locations:locations.map(location=>({names:location.names,tag:location.tag,category:location.category}))});
  });
  (incomingCategory.categories||[]).forEach(child=>findOrCreateCategory(target.categories||(target.categories=[]),child,fullPath,typeIndex));
 };
 incoming.prompt_types.forEach((type,typeIndex)=>{
  const targetType=working.prompt_types.find(item=>item.name===type.name);if(!targetType)return;
  (type.categories||[]).forEach(category=>findOrCreateCategory(targetType.categories,category,[],typeIndex));
 });
 const uniqueConflicts=[];const seen=new Set();conflicts.forEach(c=>{const key=c.text.trim().toLocaleLowerCase();if(!seen.has(key)){seen.add(key);uniqueConflicts.push(c);}});
 const uniqueSiblingCatName=(base,list)=>{
  const used=new Set((list||[]).map(c=>c.name.trim().toLocaleLowerCase()));
  if(!used.has(base.trim().toLocaleLowerCase()))return base;
  let suffix=2;while(used.has(`${base} (${suffix})`.toLocaleLowerCase()))suffix++;
  return `${base} (${suffix})`;
 };
 const apply=async choices=>{
  const choiceMap=new Map(uniqueConflicts.map((c,i)=>[c.text.trim().toLocaleLowerCase(),choices[i]]));
  const tagIdMap=new Map();
  pending.forEach(item=>{
   const key=item.tag.text.trim().toLocaleLowerCase(),choice=choiceMap.get(key);
   if(choice==="ignore"){const existing=findDuplicateTagLocationsInDictionary(item.tag.text,working.prompt_types[item.typeIndex])[0];if(existing&&item.tag.id)tagIdMap.set(item.tag.id,existing.tag.id);return;}
   if(choice==="delete")removeMatchingFromDictionary(item.tag.text,working.prompt_types[item.typeIndex]);
   item.target.tags.push(item.clone);if(item.tag.id)tagIdMap.set(item.tag.id,item.clone.id);
  });
  const mergeGroupTree=(targetList,incomingList)=>{
   (incomingList||[]).forEach(incCat=>{
    const incHasChildren=(incCat.categories||[]).length>0;
    const incGroups=incCat.tag_groups||[];
    let targetCat=targetList.find(c=>c.name.trim().toLocaleLowerCase()===incCat.name.trim().toLocaleLowerCase())||null;
    if(targetCat){
     const targetHasChildren=(targetCat.categories||[]).length>0;
     const targetHasGroups=(targetCat.tag_groups||[]).length>0;
     if(targetHasGroups&&incHasChildren){
      // Cannot convert existing leaf with Tag Groups into a parent without displacing existing groups.
      targetCat={name:uniqueSiblingCatName(`${incCat.name} (Imported)`,targetList),tag_groups:[],categories:[]};
      targetList.push(targetCat);
     }else if(targetHasChildren&&incGroups.length>0){
      // Target is a parent folder; place incoming leaf groups into a safe leaf child inside it.
      const leafName=uniqueSiblingCatName("General",targetCat.categories);
      let leaf=targetCat.categories.find(c=>c.name.trim().toLocaleLowerCase()==="general"&&(c.categories||[]).length===0);
      if(!leaf){leaf={name:leafName,tag_groups:[],categories:[]};targetCat.categories.push(leaf);}
      incGroups.forEach(group=>{
       let gName=group.name,base=gName,suffix=2;while(leaf.tag_groups.some(g=>g.name.toLocaleLowerCase()===gName.toLocaleLowerCase()))gName=`${base} (${suffix++})`;
       const ids=(group.tag_ids||[]).map(id=>tagIdMap.get(id)).filter(Boolean);
       leaf.tag_groups.push({id:globalThis.crypto?.randomUUID?.()||`group-${Date.now()}-${Math.random().toString(16).slice(2)}`,name:gName,description:typeof group.description==="string"?group.description:"",tag_ids:[...new Set(ids)]});
      });
      mergeGroupTree(targetCat.categories,incCat.categories);
      return;
     }
    }else{
     targetCat={name:incCat.name,tag_groups:[],categories:[]};
     targetList.push(targetCat);
    }
    if(incHasChildren){
     mergeGroupTree(targetCat.categories||(targetCat.categories=[]),incCat.categories);
    }else{
     const destGroups=targetCat.tag_groups||(targetCat.tag_groups=[]);
     incGroups.forEach(group=>{
      let gName=group.name,base=gName,suffix=2;while(destGroups.some(g=>g.name.toLocaleLowerCase()===gName.toLocaleLowerCase()))gName=`${base} (${suffix++})`;
      const ids=(group.tag_ids||[]).map(id=>tagIdMap.get(id)).filter(Boolean);
      destGroups.push({id:globalThis.crypto?.randomUUID?.()||`group-${Date.now()}-${Math.random().toString(16).slice(2)}`,name:gName,description:typeof group.description==="string"?group.description:"",tag_ids:[...new Set(ids)]});
     });
    }
   });
  };
  incoming.prompt_types.forEach(type=>{
   const targetType=working.prompt_types.find(item=>item.name===type.name);if(!targetType)return;
   const targetGroupCats=targetType.tag_group_categories||(targetType.tag_group_categories=[]);
   const incomingGroupCats=Array.isArray(type.tag_group_categories)
    ?type.tag_group_categories
    :(Array.isArray(type.tag_groups)&&type.tag_groups.length?[{name:"General",tag_groups:type.tag_groups,categories:[]}]:[]);
   mergeGroupTree(targetGroupCats,incomingGroupCats);
  });
  dictionary=working;resetDictionarySelection();await saveDictionary();renderPanel();showStatus("Backup data merged successfully.");
 };
 if(uniqueConflicts.length)showDuplicateResolution(uniqueConflicts,apply);else return apply([]);
}
function findDuplicateTagLocationsInDictionary(value,type){
 const key=String(value||"").trim().toLocaleLowerCase(),found=[];
 const walk=(categories,path=[])=>{(categories||[]).forEach(category=>{const names=[...path,category.name];(category.tags||[]).forEach(tag=>{if(tag.text.trim().toLocaleLowerCase()===key)found.push({tag,category,names});});walk(category.categories||[],names);});};
 walk(type?.categories||[]);return found;
}
function removeMatchingFromDictionary(value,type){
 const key=String(value||"").trim().toLocaleLowerCase(),ids=new Set();
 const walk=categories=>(categories||[]).forEach(category=>{category.tags=(category.tags||[]).filter(tag=>{if(tag.text.trim().toLocaleLowerCase()===key){ids.add(tag.id);return false;}return true;});walk(category.categories||[]);});
 walk(type.categories);
 const walkGroupCats=cats=>(cats||[]).forEach(cat=>{(cat.tag_groups||[]).forEach(group=>group.tag_ids=(group.tag_ids||[]).filter(id=>!ids.has(id)));walkGroupCats(cat.categories||[]);});
 walkGroupCats(type.tag_group_categories||[]);
 (type.tag_groups||[]).forEach(group=>group.tag_ids=(group.tag_ids||[]).filter(id=>!ids.has(id)));
}

function exportDictionaryBackup(){
 if(!dictionary){showStatus("The dictionary is not loaded.",true);return;}
 const exportedAt=new Date(),date=[String(exportedAt.getDate()).padStart(2,"0"),String(exportedAt.getMonth()+1).padStart(2,"0"),exportedAt.getFullYear()].join(".");
 const backup={format:"comfyui-advanced-tag-manager-dictionary",backup_version:2,exported_at:exportedAt.toISOString(),dictionary};
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),link=el("a");
 link.href=url;link.download=`Tag Dictionary backup file (version ${dictionary.version} Date ${date}).txt`;document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);showStatus("Dictionary backup exported.");
}

function validateBackupDictionary(data){
 const version=Number(data?.version);
 if(!data||(version!==5&&version!==6)||!Array.isArray(data.prompt_types)||data.prompt_types.length!==2)throw Error("The backup dictionary version or prompt library structure is invalid.");
 const required=["Positive Prompts","Negative Prompts"],allTagIds=new Set(),allGroupIds=new Set();
 for(const name of required){
  const type=data.prompt_types.find(item=>item?.name===name);
  if(!type||!Array.isArray(type.categories))throw Error(`The ${name} library is missing or invalid.`);
  const libraryTagIds=new Set();
  const walk=(categories)=>{
   if(!Array.isArray(categories))throw Error("A category list is invalid.");
   const names=new Set();
   for(const category of categories){
    if(!category||typeof category!=="object"||typeof category.name!=="string"||!category.name.trim()||!Array.isArray(category.tags)||!Array.isArray(category.categories))throw Error("A category entry is invalid or incomplete.");
    if(names.has(category.name.trim().toLocaleLowerCase()))throw Error(`Duplicate category name: ${category.name}`);
    names.add(category.name.trim().toLocaleLowerCase());
    for(const tag of category.tags){
     if(!tag||typeof tag!=="object"||typeof tag.id!=="string"||!tag.id.trim()||typeof tag.text!=="string"||!tag.text.trim()||typeof tag.favorite!=="boolean")throw Error(`A tag in "${category.name}" is invalid.`);
     if(allTagIds.has(tag.id))throw Error(`Duplicate tag ID: ${tag.id}`);
     allTagIds.add(tag.id);libraryTagIds.add(tag.id);
    }
    if(category.categories!==undefined)walk(category.categories);
   }
  };
  walk(type.categories);
  const validateGroupList=(groups,checkUniqueNames=true)=>{
   const groupNames=new Set();
   for(const group of groups){
    if(!group||typeof group!=="object"||typeof group.id!=="string"||!group.id.trim()||typeof group.name!=="string"||!group.name.trim()||!Array.isArray(group.tag_ids)||group.tag_ids.some(id=>typeof id!=="string"))throw Error("A tag group entry is invalid.");
    if(group.description!==undefined&&typeof group.description!=="string")throw Error(`Tag group "${group.name}" has an invalid description.`);
    if(allGroupIds.has(group.id))throw Error(`Duplicate tag group ID: ${group.id}`);
    if(new Set(group.tag_ids).size!==group.tag_ids.length)throw Error(`Duplicate tag ID in group: ${group.name}`);
    if(checkUniqueNames){
     const groupName=group.name.trim().toLocaleLowerCase();if(groupNames.has(groupName))throw Error(`Duplicate tag group name: ${group.name}`);groupNames.add(groupName);
    }
    allGroupIds.add(group.id);
    for(const id of group.tag_ids)if(!libraryTagIds.has(id))throw Error(`A tag group in ${name} references a missing or foreign tag ID: ${id}`);
   }
  };
  if(version===5){
   if(!Array.isArray(type.tag_groups))throw Error(`The ${name} library is missing or invalid.`);
   validateGroupList(type.tag_groups,true);
  }else{
   if(!Array.isArray(type.tag_group_categories))throw Error(`The ${name} Tag Group hierarchy is missing or invalid.`);
   const walkGroupCats=(cats)=>{
    if(!Array.isArray(cats))throw Error("A Tag Group category list is invalid.");
    const names=new Set();
    for(const cat of cats){
     if(!cat||typeof cat!=="object"||typeof cat.name!=="string"||!cat.name.trim()||!Array.isArray(cat.categories)||!Array.isArray(cat.tag_groups))throw Error("A Tag Group category entry is invalid or incomplete.");
     const key=cat.name.trim().toLocaleLowerCase();if(names.has(key))throw Error(`Duplicate Tag Group category name: ${cat.name}`);names.add(key);
     if(cat.categories.length>0&&cat.tag_groups.length>0)throw Error(`Parent Tag Group category "${cat.name}" cannot directly hold Tag Groups.`);
     validateGroupList(cat.tag_groups,true);
     walkGroupCats(cat.categories);
    }
   };
   walkGroupCats(type.tag_group_categories);
  }
 }
 return true;
}
function importDictionaryBackup(){
 const picker=el("input");picker.type="file";picker.accept=".txt,.json,text/plain,application/json";picker.style.display="none";document.body.appendChild(picker);
 picker.addEventListener("change",async()=>{
  const file=picker.files?.[0];if(!file){picker.remove();return;}
  try{
   const backup=JSON.parse((await file.text()).replace(/^\uFEFF/,""));
   if(backup?.format!=="comfyui-advanced-tag-manager-dictionary"||(backup?.backup_version!==1&&backup?.backup_version!==2))throw Error("This is not a supported TAG DICTIONARY backup file.");
   const data=backup.dictionary;validateBackupDictionary(data);
   const meta=file.name.match(/version\s+(\S+)\s+Date\s+(\d{2}\.\d{2}\.\d{4})/i);
   const message=meta?`You are importing Tag Dictionary backup file version ${meta[1]} Date ${meta[2]}.`:"You are importing Tag Dictionary backup file";
   showBackupChoiceDialog(message,async mode=>{
    if(mode==="cancel")return;
    try{
     if(mode==="merge"){await mergeBackupDictionary(data);return;}
     showStatus("Replacing dictionary...");
     const response=await api.fetchApi("/tag_manager/dictionary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
     const result=await response.json();if(!response.ok||!result.success)throw Error(result.error||`HTTP ${response.status}`);
     dictionary=result.dictionary;invalidateTagDictionaryCache();resetDictionarySelection();renderPanel();showStatus("Dictionary backup replaced successfully.");
    }catch(error){console.error("[TAG_MANAGER] Backup import failed:",error);showStatus(`Import failed: ${error.message}`,true);}
   });
  }catch(error){showStatus(`Backup import failed: ${error.message}`,true);}
  picker.remove();
 },{once:true});picker.click();
}
function createPanel() {
    if (overlay) return;

    overlay = el("div", "tm-overlay");

    const panel = el("div", "tm-panel");

    const header = el("div", "tm-header");
    const heading = el("div", "tm-heading");

    heading.appendChild(el("div", "tm-title", "TAG DICTIONARY"));
    heading.appendChild(
        el("div", "tm-subtitle", "Manage your shared tag collection")
    );

    header.appendChild(heading);
    header.appendChild(button("✕", closePanel, "tm-close"));

    const body = el("div", "tm-body");

    const sidebarArea = el("div", "tm-sidebar-area");

    sidebarArea.appendChild(
        el("div", "tm-section-title", "CATEGORIES")
    );

    const sidebar = el("div", "tm-sidebar");
    const categoryActions = el("div", "tm-category-actions");

    sidebarArea.appendChild(sidebar);
    sidebarArea.appendChild(categoryActions);

    const content = el("div", "tm-content");
    const toolbar = el("div", "tm-toolbar");
    const primaryRow = el("div", "tm-toolbar-primary-row");
    const search = el("input", "tm-search");
    search.type = "search";
    search.placeholder = "Search the open prompt library...";
    search.addEventListener("input", () => {
        searchText = search.value;
        renderPanel();
    });
    primaryRow.appendChild(search);
    const quickAddTag = button("+ Add Tag", () => addTag(null), "tm-primary");
    quickAddTag.classList.add("tm-toolbar-add-tag");
    primaryRow.appendChild(quickAddTag);

    const secondaryRow = el("div", "tm-toolbar-secondary-row");
    secondaryRow.appendChild(button("Import Tag List ↓", openBatchImport, "tm-import-button tm-toolbar-import-list"));
    secondaryRow.appendChild(button("Tag Group Quick Select ○", openTagGroupQuickSelect, "tm-import-button tm-toolbar-quick-select"));
    secondaryRow.appendChild(button("Import Dictionary ↓", importDictionaryBackup, "tm-import-button tm-toolbar-import-dictionary"));
    secondaryRow.appendChild(button("Export Dictionary ↑", exportDictionaryBackup, "tm-import-button tm-toolbar-export-dictionary"));
    toolbar.append(primaryRow, secondaryRow);

    const categoryTitle = el("div", "tm-category-title");
    const tagList = el("div", "tm-tag-list");

    content.appendChild(toolbar);
    content.appendChild(categoryTitle);
    content.appendChild(tagList);

    body.appendChild(sidebarArea);
    body.appendChild(content);

    const footer = el("div", "tm-footer");
    statusElement = el("div", "tm-status", "Loading dictionary...");
    footer.appendChild(statusElement);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);

    overlay.appendChild(panel);

    overlay.addEventListener("click", event => {
        if (event.target === overlay) closePanel();
    });

    document.body.appendChild(overlay);
    document.addEventListener("keydown", handleKeyDown);

    renderPanel();
}

// --------------------------------------------------
// OPEN DICTIONARY
// --------------------------------------------------

async function openDictionary() {
    if (overlay) return;

    createPanel();

    try {
        await loadDictionary();
        renderPanel();
        showStatus("Dictionary loaded.");
    } catch (error) {
        console.error("[TAG_MANAGER] Dictionary load failed:", error);
        showStatus(`Could not load dictionary: ${error.message}`, true);
    }
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

const style = document.createElement("style");

style.textContent = `
.tm-overlay {
    position: fixed;
    inset: 0;
    z-index: 100000;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0,0,0,.72);
    font-family: Arial, sans-serif;
}

.tm-panel {
    display: flex;
    flex-direction: column;
    position: relative;
    width: max-content;
    min-width: min(900px,94vw);
    max-width: 96vw;
    height: min(680px,88vh);
    color: #eee;
    background: #252525;
    border: 1px solid #555;
    border-radius: 10px;
    box-shadow: 0 12px 50px rgba(0,0,0,.6);
    overflow: hidden;
}

.tm-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 22px;
    background: #303030;
    border-bottom: 1px solid #494949;
}

.tm-title {
    font-size: 19px;
    font-weight: bold;
    letter-spacing: 1px;
}

.tm-subtitle {
    margin-top: 5px;
    color: #aaa;
    font-size: 12px;
}

.tm-body {
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
}

.tm-sidebar-area {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    width: max-content;
    min-width: 245px;
    max-width: min(520px,44vw);
    padding: 15px;
    background: #202020;
    border-right: 1px solid #454545;
}

.tm-section-title {
    margin-bottom: 12px;
    color: #999;
    font-size: 11px;
    font-weight: bold;
    letter-spacing: 1px;
}

.tm-sidebar {
    display: flex;
    flex-direction: column;
    gap: 5px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: auto;
    padding-right: 8px;
    scrollbar-gutter: stable;
}

.tm-category-actions {
    display: flex;
    flex-wrap: nowrap;
    justify-content: center;
    gap: 7px;
    padding-top: 12px;
    border-top: 1px solid #444;
}

.tm-icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 34px;
    width: 34px;
    height: 32px;
    padding: 0;
    font-size: 17px;
    line-height: 1;
}

.tm-prompt-type,
.tm-prompt-type-open {
    width: 100%; text-align: left; padding: 11px 10px; color: #eee;
    background: #303b46; border: 1px solid #4b6072; font-size: 13px; font-weight: bold;
    white-space: nowrap;
}
.tm-prompt-type-open { background: #3b5368; border-color: #7294b0; }
.tm-favorites-category { color: #f0d477; background: #51472b; border-color: #8b7741; }
.tm-tag-groups-category{color:#ffc1e3!important;background:#59334b!important;border-color:#965b7e!important}
.tm-tag-groups-toggle{color:#ffc1e3!important;background:#59334b!important;border-color:#965b7e!important}
.tm-tag-group-tree-label{background:#493343!important;border-color:#79536d!important;color:#f4d5e7!important}
.tm-tree-spacer{flex:0 0 25px;width:25px}
.tm-group-chips{display:flex;flex-wrap:wrap;align-content:flex-start;align-items:flex-start;gap:8px;padding:2px 2px 12px}
.tm-group-chip{display:inline-flex;flex:0 0 auto;align-items:center;gap:7px;width:max-content;max-width:100%;padding:5px 7px 5px 10px;background:#34303a;border:1px solid #66556d;border-radius:6px}
.tm-group-chip-text{font-size:12px;overflow-wrap:anywhere}
.tm-group-chip-remove{flex:0 0 23px;width:23px;min-width:23px;height:23px;padding:1px;color:#f0c6df!important;background:#56394c!important;border-color:#815a73!important;font-size:11px}

.tm-favorites-toggle { color: #f0d477; background: #51472b; border-color: #8b7741; }
.tm-favorite-button { min-width: 30px; padding: 5px 7px; color: #b9b9b9; font-size: 18px; line-height: 1; }
.tm-favorite-button.tm-is-favorite { color: #f0c94d; background: #51472b; border-color: #8b7741; }
.tm-category-actions .tm-button:disabled,
.tm-toolbar-add-tag:disabled { opacity: .35; cursor: not-allowed; }
.tm-category-actions .tm-soft-disabled { opacity: .45; }
.tm-import-destination-type { margin: 8px 0 3px; padding: 6px 8px; color: #8eb9dc; font-size: 11px; font-weight: bold; letter-spacing: .6px; text-transform: uppercase; }

.tm-positive-root{color:#b9edc1!important;background:#244b31!important;border-color:#39754a!important}
.tm-negative-root{color:#ffc0c0!important;background:#572b2b!important;border-color:#8c4545!important}
.tm-favorites-category{color:#f0d477!important;background:#51472b!important;border-color:#8b7741!important}
.tm-favorites-toggle{color:#f0d477!important;background:#51472b!important;border-color:#8b7741!important}
.tm-category-row[draggable="true"]{cursor:grab}
.tm-category-row.tm-dragging{opacity:.4}
.tm-category-row.tm-drop-target{outline:2px solid #55B8FF;outline-offset:1px}
.tm-category-row.tm-drop-target .tm-category-label{background:#123C73!important;border-color:#55B8FF!important;color:#fff!important}
.tm-category-row.tm-drop-before,.tm-category-row.tm-drop-after{position:relative}
.tm-category-row.tm-drop-before::before,.tm-category-row.tm-drop-after::after{content:"";position:absolute;left:0;right:0;height:3px;background:#38A8FF;border-radius:3px;z-index:5;pointer-events:none}
.tm-category-row.tm-drop-before::before{top:-4px}.tm-category-row.tm-drop-after::after{bottom:-4px}
.tm-tag-icon{min-width:29px;width:29px;height:29px;padding:3px;color:#c8a8ef!important;background:#392d4b!important;border-color:#665080!important;font-size:16px}
.tm-tag-icon:hover{color:#eadcff!important;background:#51406b!important}
.tm-move-destination-row{display:flex;align-items:center;gap:9px;padding:7px 8px;color:#eee;border-radius:4px;cursor:pointer;font-size:13px}
.tm-move-destination-row:hover{background:#3c3c3c}
.tm-move-destination-row input{accent-color:#a67bd1;flex-shrink:0}
.tm-category-row {
    display: flex;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    box-sizing: border-box;
}

.tm-tree-toggle {
    flex: 0 0 25px;
    width: 25px;
    padding: 4px 0;
    color: #b8d2e7;
    background: #293d4d;
    border-color: #405d73;
    font-size: 15px;
}

.tm-tree-toggle:disabled {
    opacity: .45;
    cursor: default;
}

.tm-category-label {
    flex: 1 0 auto;
    min-width: 0;
    background: #344b5d;
    border-color: #4d6c84;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.tm-category-selected {
    background: #466b87;
    border-color: #78a6c8;
}

.tm-content {
    display: flex;
    flex: 1 0 min(655px,50vw);
    flex-direction: column;
    min-width: min(655px,50vw);
    padding: 18px;
}

.tm-toolbar {
    display: flex;
    flex-direction: column;
    gap: 9px;
    margin-bottom: 20px;
}
.tm-toolbar-primary-row{display:flex;align-items:center;gap:10px;width:100%}
.tm-toolbar-primary-row .tm-search{flex:1 1 auto;min-width:0}
.tm-toolbar-primary-row .tm-toolbar-add-tag{flex:0 0 auto;white-space:nowrap}
.tm-toolbar-secondary-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tm-toolbar-secondary-row .tm-import-button{flex:1 1 auto;min-width:0;white-space:nowrap}
.tm-toolbar-import-list{color:#174c43!important;background:#d8f0eb!important;border-color:#a8d7cd!important}
.tm-toolbar-quick-select{color:#174c43!important;background:#cde9e3!important;border-color:#9bcfc3!important}
.tm-toolbar-import-dictionary{color:#174c43!important;background:#bde1d9!important;border-color:#86c2b4!important}
.tm-toolbar-export-dictionary{color:#fff!important;background:#24745f!important;border-color:#398d77!important}
.tm-quick-select-category,.tm-quick-select-group,.tm-quick-select-group-name{box-sizing:border-box;min-width:0;max-width:48%;padding:6px 8px;color:#eee;background:#242424;border:1px solid #666;border-radius:4px;font-size:11px}
.tm-quick-select-group-row{display:flex;gap:8px;align-items:center;width:100%;padding:5px 2px}
.tm-quick-select-group-row .tm-quick-select-group{flex:1}
.tm-quick-select-group-row .tm-quick-select-group-name{flex:1;max-width:none}
.tm-group-chip[draggable="true"]{cursor:grab}
.tm-group-chip-dragging{opacity:.4}
.tm-group-chip-drag-over{outline:2px solid #55B8FF;outline-offset:2px}


.tm-search {
    flex: 1;
    min-width: 0;
    padding: 10px 12px;
    color: #eee;
    background: #171717;
    border: 1px solid #555;
    border-radius: 5px;
    outline: none;
}

.tm-search:focus {
    border-color: #888;
}

.tm-category-title {
    margin-bottom: 12px;
    font-size: 16px;
    font-weight: bold;
}

.tm-tag-list {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 7px;
    min-height: 0;
    overflow-y: auto;
    padding-right: 5px;
}

.tm-tag-group {
    display: flex;
    flex-direction: column;
    gap: 7px;
    margin-bottom: 14px;
}

.tm-standalone-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 11px;
    border-radius: 5px;
}

.tm-standalone-heading {
    background: #343434;
    border: 1px solid #555;
}

.tm-group-title {
    min-width: 0;
    color: #eee;
    font-size: 13px;
    font-weight: bold;
    overflow-wrap: anywhere;
}

.tm-group-actions {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
}

.tm-inline-tag-input {
    box-sizing: border-box;
    width: 145px;
    min-width: 90px;
    padding: 7px 9px;
    color: #eee;
    background: #191919;
    border: 1px solid #555;
    border-radius: 5px;
    outline: none;
    font-size: 12px;
}

.tm-inline-tag-input:focus {
    border-color: #79a9d0;
}

.tm-group-empty {
    padding: 12px;
    text-align: left;
}

.tm-tag-row {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 12px;
    padding: 10px 12px;
    background: #303030;
    border: 1px solid #444;
    border-radius: 5px;
}

.tm-tag-information {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
}

.tm-tag-text {
    font-size: 13px;
}

.tm-tag-category {
    margin-top: 4px;
    color: #999;
    font-size: 11px;
}

.tm-tag-actions {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    margin-left: auto;
}

.tm-button {
    padding: 7px 10px;
    color: #ddd;
    background: #414141;
    border: 1px solid #555;
    border-radius: 5px;
    cursor: pointer;
    font-size: 12px;
}

.tm-button:hover {
    background: #555;
}

.tm-category,
.tm-category-selected {
    flex: 1 0 auto;
    width: auto;
    min-width: 0;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.tm-category-selected {
    color: white;
    background: #465b70;
    border-color: #6688aa;
}

.tm-primary {
    color: white;
    background: #365d7a;
    border-color: #527b9a;
}

.tm-primary:hover {
    background: #477696;
}

.tm-danger {
    color: #ffaaaa;
}

.tm-danger:hover {
    background: #633838;
}

.tm-close {
    width: 34px;
    height: 34px;
    padding: 0;
    font-size: 17px;
}

.tm-empty {
    padding: 20px;
    color: #999;
    text-align: center;
}

.tm-footer {
    display: flex;
    align-items: center;
    min-height: 38px;
    padding: 0 18px;
    background: #303030;
    border-top: 1px solid #494949;
}

.tm-status {
    color: #a8dca8;
    font-size: 12px;
}

/* General dialogs */

.tm-dialog-backdrop {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(0,0,0,.72);
}

.tm-dialog {
    width: min(420px,100%);
    padding: 22px;
    background: #303030;
    border: 1px solid #666;
    border-radius: 9px;
    box-shadow: 0 10px 35px rgba(0,0,0,.6);
}

.tm-dialog-title {
    margin-bottom: 16px;
    color: #fff;
    font-size: 16px;
    font-weight: bold;
}

.tm-dialog-message {
    margin-bottom: 20px;
    color: #ccc;
    font-size: 13px;
    line-height: 1.5;
}

.tm-dialog-input {
    box-sizing: border-box;
    width: 100%;
    padding: 11px 12px;
    margin-bottom: 18px;
    color: #eee;
    background: #191919;
    border: 1px solid #666;
    border-radius: 5px;
    outline: none;
    font-size: 14px;
}

.tm-dialog-input:focus {
    border-color: #79a9d0;
}

.tm-dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

/* Batch import dialog */

.tm-import-dialog {
    display: flex;
    flex-direction: column;
    width: min(540px,100%);
    max-height: 85%;
    padding: 22px;
    background: #303030;
    border: 1px solid #666;
    border-radius: 9px;
    box-shadow: 0 10px 35px rgba(0,0,0,.6);
}

.tm-import-filename {
    margin-top: -8px;
    margin-bottom: 14px;
    color: #8eb9dc;
    font-size: 12px;
    overflow-wrap: anywhere;
}

.tm-duplicate-location {
    margin-top: 7px;
    padding: 5px 8px;
    color: #a9c9e2;
    background: #292929;
    border-left: 2px solid #6389a8;
    border-radius: 3px;
    font-size: 12px;
    line-height: 1.45;
    overflow-wrap: anywhere;
}

.tm-import-label {
    margin: 8px 0;
    color: #aaa;
    font-size: 11px;
    font-weight: bold;
    letter-spacing: .7px;
}

.tm-import-select {
    width: 100%;
    padding: 10px;
    color: #eee;
    background: #191919;
    border: 1px solid #666;
    border-radius: 5px;
    font-size: 13px;
}

.tm-import-list-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 4px 0 9px;
}

.tm-import-select-all {
    display: flex;
    align-items: center;
    gap: 7px;
    color: #ddd;
    font-size: 12px;
    cursor: pointer;
}

.tm-import-count {
    flex: 1;
    color: #aaa;
    font-size: 11px;
    text-align: right;
}

.tm-import-to {
    min-width: 36px;
    padding: 5px 10px;
    font-size: 19px;
    line-height: 1;
}

.tm-import-preview {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-height: 70px;
    max-height: min(48vh, 390px);
    padding: 10px;
    overflow-y: auto;
    background: #202020;
    border: 1px solid #444;
    border-radius: 5px;
}

.tm-import-preview-row {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 4px 7px;
    color: #ddd;
    background: #363636;
    border-radius: 3px;
    cursor: pointer;
}

.tm-import-preview-row input,
.tm-import-select-all input,
.tm-import-destination-tree input {
    accent-color: #6b9fc5;
    flex-shrink: 0;
}

.tm-import-preview-tag {
    min-width: 0;
    font-size: 12px;
    overflow-wrap: anywhere;
}

.tm-import-destination-dialog {
    display: flex;
    flex-direction: column;
    width: min(430px,100%);
    max-height: 85%;
    padding: 22px;
    background: #303030;
    border: 1px solid #666;
    border-radius: 9px;
    box-shadow: 0 10px 35px rgba(0,0,0,.6);
}

.tm-import-destination-tree {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-height: 80px;
    max-height: 48vh;
    padding: 10px;
    margin-bottom: 16px;
    overflow-y: auto;
    background: #202020;
    border: 1px solid #444;
    border-radius: 5px;
}

.tm-import-destination-category,
.tm-import-destination-subcategory {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 8px;
    color: #eee;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
}

.tm-import-destination-category {
    background: #343434;
}

.tm-import-destination-subcategory {
    margin-left: 22px;
    padding-left: 12px;
    color: #b9d6ec;
    background: #263b4b;
}

.tm-import-footer {
    display: flex;
    justify-content: flex-end;
    gap: 9px;
    margin-top: 12px;
}
.tm-import-create-row{display:flex;align-items:center;gap:9px;margin-top:2px}
.tm-import-category-name{box-sizing:border-box;flex:1;min-width:0;width:auto;padding:9px 10px;color:#eee;background:#191919;border:1px solid #666;border-radius:5px;outline:none;font-size:13px}
.tm-import-category-name:focus{border-color:#79a9d0}
.tm-import-create-row .tm-button{flex:0 0 auto;white-space:nowrap}
.tm-import-destination-tree{margin-bottom:8px}
.tm-import-staged-category{color:#b9edc1;background:#294333;border:1px solid #477957}
.tm-import-staged-category:hover{background:#34563f}

.tm-bulk-controls{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;margin-bottom:8px;background:#292929;border:1px solid #484848;border-radius:5px}
.tm-bulk-actions{display:flex;align-items:center;gap:9px;min-width:0}
.tm-bulk-count{color:#aaa;font-size:11px;white-space:nowrap}
.tm-bulk-action-icon{flex:0 0 31px;width:31px;min-width:31px;height:29px;padding:0;font-size:16px;line-height:1}
.tm-bulk-action-icon:disabled{opacity:.3;cursor:not-allowed}
.tm-bulk-select-all{display:flex;align-items:center;gap:8px;margin-left:auto;color:#ddd;font-size:12px;white-space:nowrap;cursor:pointer}
.tm-bulk-select-all input,.tm-bulk-tag-checkbox{accent-color:#78a9d0;flex:0 0 16px;width:16px;height:16px}
.tm-bulk-tag-checkbox{margin:0 0 0 4px}
.tm-tag-row{align-items:center}
.tm-import-destination-type{display:flex;align-items:center;gap:8px;cursor:pointer}
.tm-import-destination-type input{accent-color:#6b9fc5}

.tm-tag-group-folder-label{background:#472c3f!important;border-color:#7d4e6d!important;color:#ffd3eb!important}
.tm-tag-group-leaf-label{background:#5a3750!important;border-color:#915b80!important;color:#ffe6f4!important}
.tm-tag-group-tree-row[draggable="true"]{cursor:grab}
.tm-tag-group-tree-row.tm-dragging{opacity:.4}
.tm-tag-group-tree-row.tm-drop-before,.tm-tag-group-tree-row.tm-drop-after{position:relative}
.tm-tag-group-tree-row.tm-drop-before::before,.tm-tag-group-tree-row.tm-drop-after::after{content:"";position:absolute;left:0;right:0;height:3px;background:#e187c0;border-radius:3px;z-index:5;pointer-events:none}
.tm-tag-group-tree-row.tm-drop-before::before{top:-4px}
.tm-tag-group-tree-row.tm-drop-after::after{bottom:-4px}
.tm-tag-group-cat-row.tm-drop-target .tm-category-label{background:#6d395e!important;border-color:#e187c0!important;color:#fff!important}
.tm-group-add-btn{font-size:12px!important;font-weight:bold;width:auto!important;min-width:34px;padding:0 7px!important}
.tm-group-description-footer{display:flex;flex-direction:column;align-items:flex-start;gap:6px;margin-top:10px;padding:10px 12px;background:#1f1d22;border:1px solid #4c3d52;border-radius:6px}
.tm-group-description-text{width:100%;color:#e2d7e8;font-size:12px;line-height:1.4;max-height:2.8em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;white-space:pre-wrap}
.tm-group-description-empty{color:#8c8294;font-style:italic}
.tm-group-description-actions{display:flex;align-items:center}
.tm-group-description-edit{flex:0 0 28px;width:28px;min-width:28px;height:26px;font-size:14px}
.tm-dialog-textarea{box-sizing:border-box;width:100%;min-height:92px;padding:10px 12px;margin-bottom:18px;color:#eee;background:#191919;border:1px solid #666;border-radius:5px;outline:none;resize:vertical;font-family:inherit;font-size:13px;line-height:1.45}
.tm-dialog-textarea:focus{border-color:#a67bd1}
.tm-quick-select-cascade{display:flex;flex-direction:column;gap:5px;margin-top:6px;padding:8px;background:#262626;border:1px solid #494949;border-radius:5px}
.tm-quick-select-leaf-note{color:#b7a8c2;font-size:11px;padding:3px 2px}
.tm-quick-select-subbtn{font-size:11px;padding:5px 8px;color:#f4d5e7!important;background:#493343!important;border-color:#79536d!important}
.tm-assign-folder-row{padding:5px 8px;color:#c9a6be;font-size:12px;font-weight:bold}
.tm-assign-leaf-header{display:flex;align-items:center;gap:7px;padding:5px 8px;color:#ffd3eb;font-size:12px;font-weight:bold;cursor:pointer}
.tm-assign-leaf-header input{accent-color:#c67ab3}
.tm-assign-empty-leaf{padding:3px 8px;color:#888;font-size:11px;font-style:italic}
`;

document.head.appendChild(style);

// --------------------------------------------------
// COMFYUI EXTENSION REGISTRATION
// --------------------------------------------------

app.registerExtension({
    name: "TAG_MANAGER.Dictionary",

    commands: [
        {
            id: COMMAND_ID,
            label: "Open TAG DICTIONARY",
            function: openDictionary
        }
    ],

    menuCommands: [
        {
            path: ["TAG MANAGER"],
            commands: [COMMAND_ID]
        }
    ]
});

console.log("[TAG_MANAGER] Dictionary panel extension loaded.");
