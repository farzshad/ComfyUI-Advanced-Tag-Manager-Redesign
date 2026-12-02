import json
import os
import re
import uuid
try:
    from aiohttp import web
    from server import PromptServer
except ImportError:
    web = None
    PromptServer = None

from .dynamic_prompt_nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS

WEB_DIRECTORY = "./web"
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]

PACKAGE_DIR = os.path.dirname(os.path.realpath(__file__))
DICTIONARY_PATH = os.path.join(PACKAGE_DIR, "tag_dictionary.json")

DEFAULT_DICTIONARY = {
    "version": 1,
    "categories": [
        {"name": "Image Quality", "tags": ["masterpiece", "best quality", "highly detailed", "ultra-detailed"]},
        {"name": "Gender", "tags": ["1girl", "1boy", "multiple girls", "multiple boys"]},
        {"name": "Appearance", "tags": ["pale skin", "fair skin", "tall", "short", "slender", "muscular"]},
        {"name": "Hair", "tags": ["long hair", "short hair", "ponytail", "twintails", "braided hair"]},
        {"name": "Eyes", "tags": ["blue eyes", "red eyes", "green eyes", "brown eyes"]},
        {"name": "Clothing", "tags": ["school uniform", "dress", "armor", "casual clothes"]},
        {"name": "Camera Angles", "tags": ["from above", "from below", "eye-level", "side view", "front view", "back view"]},
        {"name": "Poses", "tags": ["standing", "sitting", "kneeling", "lying down"]},
        {"name": "Lighting", "tags": ["cinematic lighting", "soft lighting", "dramatic lighting", "rim lighting"]},
        {"name": "Art Styles", "tags": ["anime", "semi-realistic", "cel shading", "painterly"]},
        {"name": "Action and Position", "tags": []},
        {"name": "Props", "tags": []},
    ],
}


def _clean_name(value):
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", value).strip()


def _normalize_tags(raw_tags, used_ids):
    if not isinstance(raw_tags, list):
        return []
    tags = []
    for raw_tag in raw_tags:
        text = ""
        tag_id = ""
        favorite = False
        if isinstance(raw_tag, str):
            text = _clean_name(raw_tag)
        elif isinstance(raw_tag, dict):
            text = _clean_name(str(raw_tag.get("text") or ""))
            tag_id = str(raw_tag.get("id") or "").strip()
            favorite = raw_tag.get("favorite") is True
        else:
            continue

        if not text:
            continue

        if not tag_id or tag_id in used_ids:
            tag_id = uuid.uuid4().hex
        used_ids.add(tag_id)
        tags.append({"id": tag_id, "text": text, "favorite": favorite})
    return tags


def _normalize_category_list(raw_categories, used_ids, allow_favorites=False):
    raw_list = raw_categories if isinstance(raw_categories, list) else []
    categories = []
    seen_names = set()

    for raw_cat in raw_list:
        if not isinstance(raw_cat, dict):
            continue
        is_favorites = raw_cat.get("is_favorites") is True
        name = _clean_name(raw_cat.get("name") or "")
        if is_favorites or not name or name.lower() == "★ favorites":
            continue
        key = name.lower()
        if key in seen_names:
            continue
        seen_names.add(key)

        tags = _normalize_tags(raw_cat.get("tags") or [], used_ids)
        raw_children = raw_cat.get("categories")
        if not isinstance(raw_children, list):
            raw_children = raw_cat.get("subcategories") or []
        children = _normalize_category_list(raw_children, used_ids, True)
        categories.append({"name": name, "tags": tags, "categories": children})

    if not allow_favorites:
        categories.insert(0, {"name": "★ Favorites", "is_favorites": True, "tags": [], "categories": []})

    return categories


def _collect_tag_ids(categories):
    result = set()
    for cat in categories or []:
        for tag in cat.get("tags") or []:
            if isinstance(tag, dict) and tag.get("id"):
                result.add(tag["id"])
        result.update(_collect_tag_ids(cat.get("categories") or []))
    return result


def _normalize_tag_groups(raw_groups, valid_tag_ids, used_group_ids):
    raw_list = raw_groups if isinstance(raw_groups, list) else []
    groups = []
    seen_names = set()

    for raw_group in raw_list:
        if not isinstance(raw_group, dict):
            continue
        name = _clean_name(raw_group.get("name") or "")
        key = name.lower()
        if not name or key in seen_names:
            continue
        seen_names.add(key)

        group_id = str(raw_group.get("id") or "").strip()
        if not group_id or group_id in used_group_ids:
            group_id = uuid.uuid4().hex
        used_group_ids.add(group_id)

        raw_tag_ids = raw_group.get("tag_ids") if isinstance(raw_group.get("tag_ids"), list) else []
        tag_ids = []
        seen_tag_ids = set()
        for raw_tid in raw_tag_ids:
            tid = str(raw_tid).strip()
            if tid in valid_tag_ids and tid not in seen_tag_ids:
                seen_tag_ids.add(tid)
                tag_ids.append(tid)

        desc = raw_group.get("description")
        groups.append({
            "id": group_id,
            "name": name,
            "description": desc if isinstance(desc, str) else "",
            "tag_ids": tag_ids,
        })

    return groups


def _unique_child_category_name(base_name, existing_categories):
    used = {_clean_name(c.get("name") or "").lower() for c in (existing_categories or []) if isinstance(c, dict)}
    if base_name.lower() not in used:
        return base_name
    suffix = 2
    while f"{base_name} ({suffix})".lower() in used:
        suffix += 1
    return f"{base_name} ({suffix})"


def _normalize_tag_group_category_list(raw_categories, valid_tag_ids, used_group_ids):
    raw_list = raw_categories if isinstance(raw_categories, list) else []
    categories = []
    seen_names = set()

    for raw_cat in raw_list:
        if not isinstance(raw_cat, dict):
            continue
        name = _clean_name(raw_cat.get("name") or "")
        key = name.lower()
        if not name or key in seen_names:
            continue
        seen_names.add(key)

        raw_children = raw_cat.get("categories")
        if not isinstance(raw_children, list):
            raw_children = raw_cat.get("subcategories") or []
        children = _normalize_tag_group_category_list(raw_children, valid_tag_ids, used_group_ids)
        direct_groups = _normalize_tag_groups(raw_cat.get("tag_groups") or [], valid_tag_ids, used_group_ids)

        # Parent-category descriptions are edited in the Tag Groups UI.
        # Preserve them through normalization so POST saves and subsequent GETs
        # do not discard the description entered by the user.
        raw_description = raw_cat.get("description")
        description = raw_description if isinstance(raw_description, str) else ""

        if children:
            if direct_groups:
                children.insert(0, {
                    "name": _unique_child_category_name("General", children),
                    "tag_groups": direct_groups,
                    "categories": [],
                })
            categories.append({
                "name": name,
                "description": description,
                "tag_groups": [],
                "categories": children,
            })
        else:
            categories.append({
                "name": name,
                "description": description,
                "tag_groups": direct_groups,
                "categories": [],
            })

    return categories


def _collect_normalized_group_ids(group_categories):
    result = set()
    for cat in group_categories or []:
        for group in cat.get("tag_groups") or []:
            if group.get("id"):
                result.add(group["id"])
        result.update(_collect_normalized_group_ids(cat.get("categories") or []))
    return result


def normalize_dictionary(data):
    if not isinstance(data, dict):
        raise ValueError("Dictionary must be an object.")

    used_ids = set()
    used_group_ids = set()
    version = int(data.get("version") or 1)

    positive_item = {}
    negative_item = {}

    if version >= 3:
        raw_prompt_types = data.get("prompt_types")
        if not isinstance(raw_prompt_types, list):
            raise ValueError("Prompt types must be a list.")
        by_name = {}
        for item in raw_prompt_types:
            if isinstance(item, dict):
                name = _clean_name(item.get("name") or "")
                if name in ("Positive Prompts", "Negative Prompts"):
                    by_name[name] = item
        positive_item = by_name.get("Positive Prompts", {})
        negative_item = by_name.get("Negative Prompts", {})
        positive_raw = positive_item.get("categories") or []
        negative_raw = negative_item.get("categories") or []
    else:
        if not isinstance(data.get("categories"), list):
            raise ValueError("Categories must be a list.")
        positive_raw = data["categories"]
        negative_raw = [
            {"name": "Anatomy Problems", "tags": []},
            {"name": "Image Quality Problems", "tags": []},
            {"name": "Unwanted Objects", "tags": []},
            {"name": "Style Problems", "tags": []},
        ]

    positive_categories = _normalize_category_list(positive_raw, used_ids)
    positive_tag_ids = _collect_tag_ids(positive_categories)
    negative_categories = _normalize_category_list(negative_raw, used_ids)
    negative_tag_ids = _collect_tag_ids(negative_categories)

    def _norm_group_tree(item, valid_tag_ids):
        cats = _normalize_tag_group_category_list(
            item.get("tag_group_categories") if version >= 6 else [],
            valid_tag_ids,
            used_group_ids,
        )
        existing_ids = _collect_normalized_group_ids(cats)
        legacy_groups = [
            g for g in _normalize_tag_groups(
                item.get("tag_groups") if version >= 3 else [],
                valid_tag_ids,
                used_group_ids,
            )
            if g["id"] not in existing_ids
        ]
        if legacy_groups:
            empty_leaf = next(
                (c for c in cats if c["name"].lower() == "general" and not c["categories"]),
                None,
            )
            if empty_leaf is not None:
                seen = {g["name"].lower() for g in empty_leaf["tag_groups"]}
                for g in legacy_groups:
                    next_name = g["name"]
                    suffix = 2
                    while next_name.lower() in seen:
                        next_name = f"{g['name']} ({suffix})"
                        suffix += 1
                    seen.add(next_name.lower())
                    empty_leaf["tag_groups"].append({**g, "name": next_name})
            else:
                cats.append({
                    "name": _unique_child_category_name("General", cats),
                    "tag_groups": legacy_groups,
                    "categories": [],
                })
        return cats

    return {
        "version": 6,
        "prompt_types": [
            {
                "name": "Positive Prompts",
                "categories": positive_categories,
                "tag_group_categories": _norm_group_tree(positive_item, positive_tag_ids),
            },
            {
                "name": "Negative Prompts",
                "categories": negative_categories,
                "tag_group_categories": _norm_group_tree(negative_item, negative_tag_ids),
            },
        ],
    }


def _save_dictionary(data):
    tmp_path = DICTIONARY_PATH + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=4, ensure_ascii=False)
    os.replace(tmp_path, DICTIONARY_PATH)


def _load_dictionary():
    if not os.path.exists(DICTIONARY_PATH):
        normalized = normalize_dictionary(DEFAULT_DICTIONARY)
        _save_dictionary(normalized)
        return normalized
    with open(DICTIONARY_PATH, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    return normalize_dictionary(data)


if PromptServer is not None and getattr(PromptServer, "instance", None) is not None:
    @PromptServer.instance.routes.get("/tag_manager/dictionary")
    async def get_tag_manager_dictionary(_request):
        try:
            return web.json_response(_load_dictionary())
        except Exception as exc:
            return web.json_response({"error": str(exc)}, status=500)

    @PromptServer.instance.routes.post("/tag_manager/dictionary")
    async def post_tag_manager_dictionary(request):
        try:
            payload = await request.json()
            normalized = normalize_dictionary(payload)
            _save_dictionary(normalized)
            return web.json_response({"success": True, "dictionary": normalized})
        except Exception as exc:
            return web.json_response({"success": False, "error": str(exc)}, status=400)
