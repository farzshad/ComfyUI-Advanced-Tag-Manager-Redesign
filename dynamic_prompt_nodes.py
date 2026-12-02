import json
import re

try:
    import nodes
except ImportError:
    nodes = None

POSITIVE_DEFAULT_SECTIONS = [
    {
        "id": "image-quality",
        "label": "Main Quality Tags",
        "description": "Resolution, rendering style, and visual clarity.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "scene-heading",
        "label": "Scene Heading",
        "description": "Location, setting, and time of day.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "camera-setup",
        "label": "Camera Setup",
        "description": "Shot type, angle, lens, and framing.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "identity",
        "label": "Identity",
        "description": "Character's name, age, and gender.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "traits",
        "label": "Traits",
        "description": "Permanent physical features like hair, eyes, and build.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "outfit",
        "label": "Outfit",
        "description": "Clothing, footwear, and wearable accessories.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "staging",
        "label": "Staging",
        "description": "Scene placement and relations to others.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "action",
        "label": "Action",
        "description": "Current pose, movement, or activity.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "props",
        "label": "Props",
        "description": "Standalone objects and items in the scene.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "sub-quality-tags",
        "label": "Sub Quality Tags",
        "description": "Additional quality and refinement tags.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
]

NEGATIVE_DEFAULT_SECTIONS = [
    {
        "id": "image-quality-problems",
        "label": "Image Quality Problems",
        "description": "Blur, noise, artifacts, and low resolution.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "anatomy-problems",
        "label": "Anatomy Problems",
        "description": "Extra limbs, bad hands, and distorted faces.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "style-problems",
        "label": "Style Problems",
        "description": "Unintended art styles, filters, or color shifts.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
    {
        "id": "unwanted-objects",
        "label": "Unwanted Objects",
        "description": "Distracting items, watermarks, text, and background clutter.",
        "text": "",
        "enabled": True,
        "collapsed": False,
    },
]


def _read_sections(sections_json, defaults):
    try:
        data = json.loads(sections_json) if isinstance(sections_json, str) else (sections_json or {})
    except Exception:
        data = {}

    if not isinstance(data, dict) or not isinstance(data.get("sections"), list):
        data = {"sections": defaults}

    sections = []
    seen_ids = set()
    for index, raw in enumerate(data["sections"]):
        if not isinstance(raw, dict):
            continue
        section_id = str(raw.get("id") or "").strip()
        if not section_id or section_id in seen_ids:
            section_id = f"section-{index + 1}"
        seen_ids.add(section_id)
        sections.append({
            "id": section_id,
            "label": raw.get("label") if isinstance(raw.get("label"), str) else "",
            "text": raw.get("text") if isinstance(raw.get("text"), str) else "",
            "enabled": raw.get("enabled") is not False,
            "break_after": raw.get("break_after") is True,
        })
    return sections


def _format_enabled_sections(sections):
    chunks = []
    current_tags = []
    seen = set()

    for section in sections:
        if not section["enabled"]:
            continue

        section_tags = []
        for part in re.split(r"[,\r\n]+", section["text"] or ""):
            tag = re.sub(r"\s+", " ", part).strip()
            if not tag:
                continue
            key = tag.lower()
            if key in seen:
                continue
            seen.add(key)
            section_tags.append(tag)

        if section_tags:
            current_tags.extend(section_tags)
            if section.get("break_after"):
                chunks.append(", ".join(current_tags))
                current_tags = []

    if current_tags:
        chunks.append(", ".join(current_tags))

    return " BREAK ".join(chunks)


def _combine_prompt(prompt_text, sections):
    section_prompt = _format_enabled_sections(sections)
    direct_prompt = prompt_text.strip() if isinstance(prompt_text, str) else ""
    if direct_prompt and section_prompt:
        return f"{direct_prompt}, {section_prompt}"
    return direct_prompt or section_prompt


def _encode_prompt_with_break(clip, prompt_text):
    """
    Encode each non-empty BREAK-delimited prompt segment separately, then
    concatenate the resulting conditionings. Stock ComfyUI CLIPTextEncode
    treats the word BREAK as ordinary text, so this explicitly implements
    the separator behavior for this custom node.
    """
    segments = [
        segment.strip()
        for segment in re.split(r"\s+BREAK\s+", str(prompt_text or "").strip())
        if segment.strip()
    ]

    if not segments:
        segments = [""]

    if len(segments) == 1:
        if nodes is not None and hasattr(nodes, "CLIPTextEncode"):
            return nodes.CLIPTextEncode().encode(clip, segments[0])[0]
        return clip.encode_from_tokens_scheduled(clip.tokenize(segments[0]))

    if nodes is None or not hasattr(nodes, "ConditioningConcat"):
        raise RuntimeError(
            "BREAK is enabled, but ComfyUI's ConditioningConcat node is unavailable. "
            "Cannot combine separately encoded prompt sections."
        )

    conditionings = []
    for segment in segments:
        if nodes is not None and hasattr(nodes, "CLIPTextEncode"):
            conditioning = nodes.CLIPTextEncode().encode(clip, segment)[0]
        else:
            conditioning = clip.encode_from_tokens_scheduled(clip.tokenize(segment))
        conditionings.append(conditioning)

    result = conditionings[0]
    concat_node = nodes.ConditioningConcat()
    for next_conditioning in conditionings[1:]:
        result = concat_node.concat(result, next_conditioning)[0]
    return result


def _fallback_estimate_tokens(text):
    pieces = re.findall(r"\w+|[^\s\w]", text or "")
    total = 0
    for piece in pieces:
        if re.fullmatch(r"\w+", piece):
            total += max(1, (len(piece) + 3) // 4)
        else:
            total += 1
    return total


def _count_clip_tokens(clip, text):
    clean_text = str(text or "").strip()
    if not clean_text:
        return 0
    try:
        # ComfyUI assigns word ID 0 to special tokens and padding. Counting
        # non-zero word IDs avoids assuming that every tokenizer uses the
        # same BOS, EOS, or padding token IDs.
        tokens = clip.tokenize(clean_text, return_word_ids=True)
        if isinstance(tokens, dict):
            best_count = 0
            found_word_ids = False
            for stream in tokens.values():
                if not isinstance(stream, list):
                    continue
                stream_count = 0
                stream_has_word_ids = False
                for chunk in stream:
                    if not isinstance(chunk, (list, tuple)):
                        continue
                    for entry in chunk:
                        if not isinstance(entry, (list, tuple)) or len(entry) < 3:
                            continue
                        stream_has_word_ids = True
                        word_id = entry[2]
                        if isinstance(word_id, (int, float)) and word_id != 0:
                            stream_count += 1
                if stream_has_word_ids:
                    found_word_ids = True
                    best_count = max(best_count, stream_count)
            if found_word_ids:
                return best_count
    except Exception:
        pass
    # Compatibility fallback for custom or older tokenizers that do not
    # expose ComfyUI's optional word-ID metadata.
    return _fallback_estimate_tokens(clean_text)


class _BaseDynamicPromptEncoder:
    DEFAULT_SECTIONS = POSITIVE_DEFAULT_SECTIONS
    RETURN_TYPES = ("CONDITIONING",)
    FUNCTION = "encode"
    CATEGORY = "conditioning"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "clip": ("CLIP",),
                "sections_json": (
                    "STRING",
                    {
                        "default": json.dumps({"version": 1, "sections": cls.DEFAULT_SECTIONS}),
                        "multiline": True,
                    },
                ),
            },
            "optional": {
                "prompt": ("STRING", {"forceInput": True, "default": ""}),
            },
        }

    def encode(self, clip, sections_json="", prompt=""):
        sections = _read_sections(sections_json, self.DEFAULT_SECTIONS)
        combined_prompt = _combine_prompt(prompt, sections)

        conditioning = _encode_prompt_with_break(clip, combined_prompt)

        total_count = sum(
            _count_clip_tokens(clip, segment)
            for segment in re.split(r"\s+BREAK\s+", combined_prompt.strip())
            if segment.strip()
        )
        section_counts = [
            {"id": section["id"], "count": _count_clip_tokens(clip, section["text"])}
            for section in sections
        ]

        return {
            "ui": {
                "total_token_count": [total_count],
                "section_token_counts": [json.dumps(section_counts)],
            },
            "result": (conditioning,),
        }


class AdvancedPositivePromptEncoder(_BaseDynamicPromptEncoder):
    DEFAULT_SECTIONS = POSITIVE_DEFAULT_SECTIONS


class AdvancedNegativePromptEncoder(_BaseDynamicPromptEncoder):
    DEFAULT_SECTIONS = NEGATIVE_DEFAULT_SECTIONS


NODE_CLASS_MAPPINGS = {
    "AdvancedPositivePromptEncoder": AdvancedPositivePromptEncoder,
    "AdvancedNegativePromptEncoder": AdvancedNegativePromptEncoder,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "AdvancedPositivePromptEncoder": "Positive CLIP Text Encode (Prompt)",
    "AdvancedNegativePromptEncoder": "Negative CLIP Text Encode (Prompt)",
}
