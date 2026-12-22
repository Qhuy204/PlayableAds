#!/usr/bin/env python3
"""Build Lumina Google playable variants from the supplied Dearly creative templates."""

from __future__ import annotations

import base64
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / "google-clones"
ASSETS = OUTPUT / "assets"
PREVIEW = OUTPUT / "preview"
PACKAGES = OUTPUT / "google"
APP_ICON = PROJECT / "assets" / "lumina-icon.jpg"
STORE_URL = "https://play.google.com/store/apps/details?id=com.asiadragon.aichat.roleplay"
EXIT_API = "https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"
DOWNLOADS = Path.home() / "Downloads"

PICK_SOURCE = DOWNLOADS / (
    "Dearly__AI_Love_Chat-2026-12-10-ba732ea131ecfc8da4560aebce5bba04-0.html"
)
CHAT_SOURCE = DOWNLOADS / (
    "Dearly__AI_Love_Chat-2026-12-14-450bff0ccb710ea52dc8d2b98e084e96-0.html"
)
HERO_SOURCE = DOWNLOADS / (
    "Dearly__AI_Love_Chat-2026-12-14-9d34b7674f235970d24db499588ff929-0.html"
)

VARIANTS = [
    {
        "slug": "01-pick-luna-mira",
        "family": "Pick Your Girl",
        "kind": "pick",
        "ask": "Who do you want <b>tonight</b>?",
        "girls": [("Luna", "api-luna.jpg"), ("Mira", "api-mira.jpg")],
        "sub": "Choose a character and start your story in Lumina.<br>Adults 21+ only.",
    },
    {
        "slug": "02-pick-nia-mira",
        "family": "Pick Your Girl",
        "kind": "pick",
        "ask": "Who would you like to <b>meet</b>?",
        "girls": [("Nia", "api-nia.jpg"), ("Mira", "api-mira.jpg")],
        "sub": "Find a character who matches your mood.<br>Adults 21+ only.",
    },
    {
        "slug": "03-pick-kai-soren",
        "family": "Pick Your Girl",
        "kind": "pick",
        "ask": "Choose your <b>next story</b>",
        "girls": [("Kai", "api-kai.jpg"), ("Soren", "api-soren.jpg")],
        "sub": "Meet your next conversation partner in Lumina.<br>Adults 21+ only.",
    },
    {
        "slug": "04-pick-lexi-harper",
        "family": "Pick Your Girl",
        "kind": "pick",
        "ask": "Who do you want <b>tonight</b>?",
        "girls": [("Lexi", "ref-4d8c5054e53f.jpg"), ("Harper", "ref-c269fa313f2b.jpg")],
        "sub": "Pick a character, then keep the conversation going.<br>Adults 21+ only.",
    },
    {
        "slug": "05-chat-luna-daily-talk",
        "family": "Make Her Smile",
        "kind": "chat",
        "character": "Luna",
        "image": "api-luna.jpg",
        "opening": "Long day? Tell me one good thing that happened. ✨",
        "prompts": [
            ("☀️", "Tell you about my day", "I want to hear all of it. What was the best part?"),
            ("💬", "Ask you something random", "Okay, ask away. I promise to make it interesting."),
            ("😂", "Make you laugh", "That actually made me smile. Your turn again?"),
            ("💖", "Keep chatting", "I'm right here. What do you want to talk about next?"),
        ],
        "sub": "Pick a prompt and start a character chat.<br>Adults 21+ only.",
    },
    {
        "slug": "06-chat-mira-travel",
        "family": "Make Her Smile",
        "kind": "chat",
        "character": "Mira",
        "image": "api-mira.jpg",
        "opening": "If you could disappear for a weekend, where would we go? 🌙",
        "prompts": [
            ("✈️", "Plan a little trip", "Somewhere quiet with a view sounds perfect. Where first?"),
            ("🌊", "Go somewhere by the sea", "I can almost hear the waves already. Tell me more."),
            ("🏙️", "Explore a new city", "Let's wander until we find our favorite little place."),
            ("💬", "Ask about her dream", "A slow morning and a long conversation. What about you?"),
        ],
        "sub": "Explore a story together in Lumina.<br>Adults 21+ only.",
    },
    {
        "slug": "07-chat-nia-cooking",
        "family": "Make Her Smile",
        "kind": "chat",
        "character": "Nia",
        "image": "api-nia.jpg",
        "opening": "Let's make something good tonight. What are you craving? 🍓",
        "prompts": [
            ("🍜", "Something cozy", "Comfort food it is. Want to choose the first ingredient?"),
            ("🍓", "Something sweet", "I knew you had a sweet side. What should we make?"),
            ("🥗", "A fresh idea", "Let's keep it simple and make it colorful."),
            ("💬", "Surprise me", "Challenge accepted. I have a fun idea for us."),
        ],
        "sub": "Choose a prompt and see where the chat goes.<br>Adults 21+ only.",
    },
    {
        "slug": "08-chat-kai-study",
        "family": "Make Her Smile",
        "kind": "chat",
        "character": "Kai",
        "image": "api-kai.jpg",
        "opening": "Need a focus buddy? Tell me what you're working on. 📚",
        "prompts": [
            ("📚", "Help me focus", "Let's break it into one small step. What's first?"),
            ("🧠", "Quiz me", "Deal. I'll start easy, then make it interesting."),
            ("☕", "Take a quick break", "Good call. What's your ideal reset?"),
            ("💬", "Talk it through", "I'm listening. Let's figure it out together."),
        ],
        "sub": "Talk with a character who gets your vibe.<br>Adults 21+ only.",
    },
    {
        "slug": "09-first-move-luna",
        "family": "First Move",
        "kind": "hero",
        "character": "Luna",
        "image": "api-luna.jpg",
        "badge": "New match",
        "ask": "Your first move on <b>Luna</b>",
        "a": "Say hi",
        "b": "Ask about her day",
        "blur": False,
        "sub": "Start a character conversation in Lumina.<br>Adults 21+ only.",
    },
    {
        "slug": "10-first-move-mira",
        "family": "First Move",
        "kind": "hero",
        "character": "Mira",
        "image": "api-mira.jpg",
        "badge": "Your story starts",
        "ask": "What would you say to <b>Mira</b>?",
        "a": "Ask a question",
        "b": "Send a warm hello",
        "blur": False,
        "sub": "Choose a message and keep the story going.<br>Adults 21+ only.",
    },
    {
        "slug": "11-first-move-nia",
        "family": "First Move",
        "kind": "hero",
        "character": "Nia",
        "image": "api-nia.jpg",
        "badge": "Online now",
        "ask": "Make the first move on <b>Nia</b>",
        "a": "Say hey",
        "b": "Start with a joke",
        "blur": False,
        "sub": "Meet fictional characters and start chatting.<br>Adults 21+ only.",
    },
    {
        "slug": "12-first-move-cassie",
        "family": "First Move",
        "kind": "hero",
        "character": "Cassie",
        "image": "ref-66265fb7f7ab.jpg",
        "badge": "New match",
        "ask": "Your first move on <b>Cassie</b>",
        "a": "Say hi",
        "b": "Ask her a question",
        "blur": False,
        "sub": "Choose a character and start a new conversation.<br>Adults 21+ only.",
    },
    {
        "slug": "13-new-photo-melanie",
        "family": "One New Photo",
        "kind": "hero",
        "character": "Melanie",
        "image": "ref-75473a820129.jpg",
        "badge": "1 new photo",
        "ask": "<b>Melanie</b> sent you a photo",
        "a": "Ask about the photo",
        "b": "Keep chatting",
        "blur": True,
        "sub": "Open Lumina and continue the character chat.<br>Adults 21+ only.",
    },
    {
        "slug": "14-new-photo-hope",
        "family": "One New Photo",
        "kind": "hero",
        "character": "Hope",
        "image": "ref-5baeb99fb6de.jpg",
        "badge": "New message",
        "ask": "<b>Hope</b> has something to show you",
        "a": "Ask what happened",
        "b": "Send a reply",
        "blur": True,
        "sub": "Start a story with fictional AI characters.<br>Adults 21+ only.",
    },
    {
        "slug": "15-new-photo-luna",
        "family": "One New Photo",
        "kind": "hero",
        "character": "Luna",
        "image": "api-luna.jpg",
        "badge": "1 new photo",
        "ask": "<b>Luna</b> sent you a photo",
        "a": "Ask about it",
        "b": "Send a message",
        "blur": True,
        "sub": "Meet a character and keep the conversation going.<br>Adults 21+ only.",
    },
    {
        "slug": "16-new-photo-mira",
        "family": "One New Photo",
        "kind": "hero",
        "character": "Mira",
        "image": "api-mira.jpg",
        "badge": "A new moment",
        "ask": "<b>Mira</b> shared a new moment",
        "a": "Ask her about it",
        "b": "Send a warm reply",
        "blur": True,
        "sub": "Pick a reply and start your Lumina story.<br>Adults 21+ only.",
    },
    {
        "slug": "17-late-night-mira",
        "family": "Late Night Chat",
        "kind": "hero",
        "character": "Mira",
        "image": "api-mira.jpg",
        "badge": "Still awake",
        "ask": "<b>Mira</b> is still up tonight",
        "a": "Talk for a while",
        "b": "Ask about her day",
        "blur": False,
        "sub": "Your next character conversation starts here.<br>Adults 21+ only.",
    },
    {
        "slug": "18-late-night-kai",
        "family": "Late Night Chat",
        "kind": "hero",
        "character": "Kai",
        "image": "api-kai.jpg",
        "badge": "Late night",
        "ask": "<b>Kai</b> has a story for you",
        "a": "Hear the story",
        "b": "Ask a question",
        "blur": False,
        "sub": "Choose a character, then see where the chat goes.<br>Adults 21+ only.",
    },
    {
        "slug": "19-late-night-hope",
        "family": "Late Night Chat",
        "kind": "hero",
        "character": "Hope",
        "image": "ref-5baeb99fb6de.jpg",
        "badge": "Home alone",
        "ask": "<b>Hope</b> wants someone to talk to",
        "a": "Keep her company",
        "b": "Ask what's on her mind",
        "blur": False,
        "sub": "Start a fictional character chat in Lumina.<br>Adults 21+ only.",
    },
    {
        "slug": "20-late-night-soren",
        "family": "Late Night Chat",
        "kind": "hero",
        "character": "Soren",
        "image": "api-soren.jpg",
        "badge": "A new story",
        "ask": "<b>Soren</b> is waiting for your reply",
        "a": "Say hello",
        "b": "Ask what's next",
        "blur": False,
        "sub": "Meet a fictional character and start talking.<br>Adults 21+ only.",
    },
]

PORTRAITS = {
    "golden-glamour": {"person": "Ayla", "file": "user-portrait-12.jpg", "style": "Supplied image 12", "id": None, "source": "user-supplied"},
    "bali-days": {"person": "Bianca", "file": "style-bali-days.jpg", "style": "Bali Days", "id": "tpl-1780904437208-qer0pfu"},
    "sunny-picnic": {"person": "Ayla", "file": "user-portrait-13.jpg", "style": "Supplied image 13", "id": None, "source": "user-supplied"},
    "beachfront-dinner": {"person": "Rosie", "file": "candidate-tropical-wink.jpg", "style": "Tropical Wink", "id": "tpl-1780906988359-s37s4yx"},
    "red-horizon": {"person": "Scarlett", "file": "style-red-horizon.jpg", "style": "Red Horizon", "id": "tpl-1781345520801-n58gn0u"},
    "black-elegance": {"person": "Tessa", "file": "style-black-elegance.jpg", "style": "Black Elegance", "id": "tpl-1781370865078-gxb0ztk"},
    "resort-muse": {"person": "Ivy", "file": "style-resort-muse.jpg", "style": "Resort Muse", "id": "tpl-1781372662189-q5iolq7"},
    "ocean-elegance": {"person": "Celeste", "file": "candidate-wild-falls.jpg", "style": "Wild Falls", "id": "tpl-1780907577400-x75510e"},
    "golden-coast": {"person": "Soleil", "file": "style-golden-coast.jpg", "style": "Golden Coast", "id": "tpl-1781371412613-1l6ul31"},
    "coastal-muse": {"person": "Maren", "file": "candidate-endless-summer.jpg", "style": "Endless Summer", "id": "tpl-1780822290423-85q1pqa"},
    "frozen-time": {"person": "Rue", "file": "candidate-deep-sea.jpg", "style": "Deep Sea", "id": "tpl-1781078409135-1f2xjrp"},
    "petal-whisper": {"person": "Hazel", "file": "candidate-pink-sunset.jpg", "style": "Pink Sunset", "id": "tpl-1781001275054-y8z06wy"},
    "urban-motion": {"person": "Quinn", "file": "candidate-elevator-chic.jpg", "style": "Elevator Chic", "id": "tpl-1780821560810-u23jotf"},
    "night-flash": {"person": "Ayla", "file": "user-portrait-01.jpg", "style": "Supplied image 1", "id": None, "source": "user-supplied"},
    "flower-reach": {"person": "Celine", "file": "user-portrait-02.jpg", "style": "Supplied image 2", "id": None, "source": "user-supplied"},
    "flower-embrace": {"person": "Nyra", "file": "user-portrait-03.jpg", "style": "Supplied image 3", "id": None, "source": "user-supplied"},
    "rose-elegance": {"person": "Liora", "file": "user-portrait-04.jpg", "style": "Supplied image 4", "id": None, "source": "user-supplied"},
    "tulip-field": {"person": "Liora", "file": "user-portrait-05.jpg", "style": "Supplied image 5", "id": None, "source": "user-supplied"},
    "fairy-tulip": {"person": "Mika", "file": "user-portrait-06.jpg", "style": "Supplied image 6", "id": None, "source": "user-supplied"},
    "white-cherry-blossoms": {"person": "Sasha", "file": "user-portrait-07.jpg", "style": "Supplied image 7", "id": None, "source": "user-supplied"},
    "sunflower-hill": {"person": "Rina", "file": "user-portrait-08.jpg", "style": "Supplied image 8", "id": None, "source": "user-supplied"},
    "bloom-with-me": {"person": "Mina", "file": "user-portrait-09.jpg", "style": "Supplied image 9", "id": None, "source": "user-supplied"},
    "night-date": {"person": "Ayla", "file": "user-portrait-10.jpg", "style": "Supplied image 10", "id": None, "source": "user-supplied"},
    "chamomile-bouquet": {"person": "Ayla", "file": "user-portrait-11.jpg", "style": "Supplied image 11", "id": None, "source": "user-supplied"},
}

PICK_PERSONAS = {
    "01-pick-luna-mira": ["golden-glamour", "bali-days"],
    "02-pick-nia-mira": ["sunny-picnic", "beachfront-dinner"],
    "03-pick-kai-soren": ["red-horizon", "black-elegance"],
    "04-pick-lexi-harper": ["resort-muse", "ocean-elegance"],
}

SINGLE_PERSONAS = {
    "05-chat-luna-daily-talk": "golden-coast",
    "06-chat-mira-travel": "coastal-muse",
    "07-chat-nia-cooking": "frozen-time",
    "08-chat-kai-study": "petal-whisper",
    "09-first-move-luna": "urban-motion",
    "10-first-move-mira": "night-flash",
    "11-first-move-nia": "flower-reach",
    "12-first-move-cassie": "flower-embrace",
    "13-new-photo-melanie": "rose-elegance",
    "14-new-photo-hope": "tulip-field",
    "15-new-photo-luna": "fairy-tulip",
    "16-new-photo-mira": "white-cherry-blossoms",
    "17-late-night-mira": "sunflower-hill",
    "18-late-night-kai": "bloom-with-me",
    "19-late-night-hope": "night-date",
    "20-late-night-soren": "chamomile-bouquet",
}

OUTPUT_SLUGS = {
    "01-pick-luna-mira": "01-pick-isadora-bianca",
    "02-pick-nia-mira": "02-pick-lila-rosie",
    "03-pick-kai-soren": "03-pick-scarlett-tessa",
    "04-pick-lexi-harper": "04-pick-ivy-celeste",
    "05-chat-luna-daily-talk": "05-chat-soleil-daily-talk",
    "06-chat-mira-travel": "06-chat-maren-travel",
    "07-chat-nia-cooking": "07-chat-rue-cooking",
    "08-chat-kai-study": "08-chat-hazel-study",
    "09-first-move-luna": "09-first-move-quinn",
    "10-first-move-mira": "10-first-move-piper",
    "11-first-move-nia": "11-first-move-marisol",
    "12-first-move-cassie": "12-first-move-alina",
    "13-new-photo-melanie": "13-new-photo-rhea",
    "14-new-photo-hope": "14-new-photo-talia",
    "15-new-photo-luna": "15-new-photo-elodie",
    "16-new-photo-mira": "16-new-photo-mei",
    "17-late-night-mira": "17-late-night-flora",
    "18-late-night-kai": "18-late-night-clara",
    "19-late-night-hope": "19-late-night-etta",
    "20-late-night-soren": "20-late-night-mae",
}


def apply_style_personas() -> None:
    for variant in VARIANTS:
        source_slug = variant["slug"]
        if variant["kind"] == "pick":
            keys = PICK_PERSONAS[source_slug]
            variant["girls"] = [
                (PORTRAITS[key]["person"], PORTRAITS[key]["file"])
                for key in keys
            ]
            variant["portraitKeys"] = keys
        else:
            key = SINGLE_PERSONAS[source_slug]
            portrait = PORTRAITS[key]
            variant["character"] = portrait["person"]
            variant["image"] = portrait["file"]
            variant["portraitKeys"] = [key]
            if variant["kind"] == "hero":
                variant["ask"] = re.sub(
                    r"(?<=<b>)[^<]+(?=</b>)",
                    portrait["person"],
                    variant["ask"],
                    count=1,
                )
        variant["slug"] = OUTPUT_SLUGS[source_slug]


def data_uri(path: Path) -> str:
    mime = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}[path.suffix.lower()]
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if old not in text:
        raise ValueError(f"Could not find {label} in source template")
    return text.replace(old, new, 1)


def js(value: object) -> str:
    return json.dumps(value, ensure_ascii=True, separators=(",", ":"))


def patch_shared_google_contract(html: str, title: str) -> str:
    html = re.sub(
        r'<script[^>]+src=["\']https://sp2cdn-idea-global\.zingfront\.com/[^"\']+["\'][^>]*>\s*</script>',
        "",
        html,
        flags=re.I,
    )
    html = re.sub(
        r'<script>\s*var clickTag="[^"]*";\s*</script>',
        "",
        html,
        flags=re.I,
    )
    html = re.sub(r"<body[^>]*>", "<body>", html, count=1, flags=re.I)

    html = replace_once(
        html,
        'var CT=window.clickTag||"https://play.google.com/store";',
        "",
        "legacy clickTag fallback",
    )
    legacy_exit = re.search(r"function exit\(\)\s*\{.*?\n\}", html, flags=re.S)
    if not legacy_exit:
        raise ValueError("Could not find legacy exit handler")
    google_exit = """function exit(){
  try{if(window.ExitApi&&typeof ExitApi.exit==="function")ExitApi.exit();}catch(e){}
}"""
    html = html[: legacy_exit.start()] + google_exit + html[legacy_exit.end() :]

    click_layer = re.compile(
        r'\s*var cl=document\.getElementById\("clickLayer"\);\s*'
        r'if\(cl\)cl\.addEventListener\("click",function\(e\)\{\s*'
        r'var se=document\.getElementById\("sEnd"\);\s*'
        r'if\(se&&se\.classList\.contains\("on"\)\)\{e\.preventDefault\(\);exit\(\);\}\s*'
        r'\}\);',
        re.S,
    )
    html, removed = click_layer.subn("", html, count=1)
    if removed != 1:
        raise ValueError("Could not remove the full-screen store exit listener")

    html = re.sub(
        r"\.logo\{[^}]*\}",
        '.logo{width:50px;height:17px;display:flex;align-items:center;opacity:.95}'
        '.logo:before{content:"Lumina";font:italic 700 14px/1 Georgia,serif;letter-spacing:-.4px;color:#fff}',
        html,
        count=1,
    )
    app_icon_uri = data_uri(APP_ICON)
    html = re.sub(
        r'(<div class="endapp">\s*<img src=")data:image/[^;]+;base64,[^"]+(" alt)',
        rf"\g<1>{app_icon_uri}\2",
        html,
        count=1,
    )
    html = html.replace("Dearly — AI Girlfriend Chat", "Lumina: Character AI Chat")
    html = re.sub(r"<title>Dearly - [^<]+</title>", f"<title>Lumina - {title}</title>", html, count=1)

    head_patch = (
        '<script>window.__PLAYABLE_NETWORK__="google";'
        f'var clickTag="{STORE_URL}";</script>\n'
        '<meta name="ad.orientation" content="portrait">\n'
        f'<script src="{EXIT_API}"></script>'
    )
    title_match = re.search(r"<title>", html, flags=re.I)
    if not title_match:
        raise ValueError("Could not locate the title tag")
    html = html[: title_match.start()] + head_patch + "\n" + html[title_match.start() :]

    qa = """
<script>
window.__qa=function(){
  var end=document.getElementById("sEnd");
  return {screen:end&&end.classList.contains("on")?"endcard":"play",
    installReady:!!document.getElementById("cta"),
    images:[].slice.call(document.images).every(function(i){
      return !i.getAttribute("src")||(i.complete&&i.naturalWidth>0);
    })};
};
</script>
"""
    html = html.replace("</body>", qa + "</body>")
    return html


def build_pick(source: str, variant: dict) -> str:
    girls = [
        {"name": name, "img": data_uri(ASSETS / image)}
        for name, image in variant["girls"]
    ]
    cfg = {
        "ask": variant["ask"],
        "girls": girls,
        "sub": variant["sub"],
    }
    script = "var CFG=" + js(cfg) + ";"
    html, count = re.subn(r"var CFG\s*=\s*\{.*?\};", script, source, count=1, flags=re.S)
    if count != 1:
        raise ValueError("Could not replace Pick Your Girl config")
    return patch_shared_google_contract(html, variant["family"])


def build_hero(source: str, variant: dict) -> str:
    cfg = {
        "girl": {
            "name": variant["character"],
            "img": data_uri(ASSETS / variant["image"]),
        },
        "badge": variant["badge"],
        "ask": variant["ask"],
        "a": variant["a"],
        "b": variant["b"],
        "sub": variant["sub"],
    }
    if variant["blur"]:
        cfg["blur"] = True
    script = "var CFG=" + js(cfg) + ";"
    html, count = re.subn(r"var CFG\s*=\s*\{.*?\};", script, source, count=1, flags=re.S)
    if count != 1:
        raise ValueError("Could not replace hero config")
    return patch_shared_google_contract(html, variant["family"])


def chat_script(variant: dict) -> str:
    cfg = {
        "name": variant["character"],
        "image": data_uri(ASSETS / variant["image"]),
        "opening": variant["opening"],
        "prompts": [
            {"emoji": emoji, "text": text, "reply": reply}
            for emoji, text, reply in variant["prompts"]
        ],
        "sub": variant["sub"],
    }
    payload = js(cfg)
    return f"""(function(){{
"use strict";
PA.boot();
var CFG={payload};
var GIRL={{name:CFG.name,img:CFG.image}};
var msgs=document.getElementById("msgs"),shelf=document.getElementById("shelf"),
    bfill=document.getElementById("bfill"),blv=document.getElementById("blv"),
    prompt=document.getElementById("prompt"),hand=document.getElementById("hand"),
    s1=document.getElementById("s1"),busy=false,sent=0,hb;
var avatar=document.querySelector(".ava img");
if(avatar)avatar.src=CFG.image;
var name=document.querySelector(".cname");
if(name)name.textContent=CFG.name;
var gem=document.querySelector(".gemwrap");
if(gem)gem.innerHTML="✨ <b>AI</b>";
var bond=document.querySelector(".bond");
if(bond)bond.innerHTML='<span>💖 Chat</span><div class="bbar"><div class="bfill" id="bfill"></div></div><span id="blv">Start</span>';
bfill=document.getElementById("bfill");blv=document.getElementById("blv");
var bg=document.querySelector(".chatbg");if(bg)bg.src=CFG.image;
PA.bubble(msgs,CFG.opening,"her");
CFG.prompts.forEach(function(option,index){{
  var el=document.createElement("div");el.className="gift";el.setAttribute("data-prompt",String(index));
  el.innerHTML='<div class="em">'+option.emoji+'</div><div class="gn">'+option.text+'</div><div class="gp">TAP TO SEND</div>';
  el.addEventListener("click",function(){{send(option,el);}});
  shelf.appendChild(el);
}});
function placeHand(){{
  var first=shelf.querySelector(".gift:not(.gone)");
  if(!first){{hand.style.display="none";return;}}
  var sr=s1.getBoundingClientRect(),gr=first.getBoundingClientRect(),sc=sr.width/320||1;
  hand.style.left=(((gr.left-sr.left)+gr.width/2)/sc-15)+"px";
  hand.style.top=(((gr.top-sr.top)+gr.height/2)/sc-15)+"px";
}}
placeHand();hb=setInterval(placeHand,900);
function send(option,el){{
  if(busy||el.classList.contains("gone"))return;
  busy=true;el.classList.add("gone");sent++;
  PA.bubble(msgs,option.text,"me");
  var typing=PA.typing(msgs);
  PA.hearts(s1,150,300);
  bfill.style.width=sent===1?"55%":"100%";
  blv.textContent=sent===1?"Keep going":"Ready";
  prompt.textContent=sent===1?"Choose one more message":"She's replying...";
  setTimeout(function(){{
    typing.remove();PA.bubble(msgs,option.reply,"her");busy=false;
    if(sent>=2){{
      clearInterval(hb);hand.style.display="none";
      prompt.textContent="💕 Keep the conversation going";
      setTimeout(function(){{PA.endCard(GIRL,CFG.sub);}},850);
    }}else{{placeHand();}}
  }},780);
}}
}})();"""


def build_chat(source: str, variant: dict) -> str:
    source = source.replace("🎁 Send her a gift", "💬 Pick a message")
    image_uri = data_uri(ASSETS / variant["image"])
    html = re.sub(
        r'(<img class="chatbg" src=")data:image/[^;]+;base64,[^"]+(" alt)',
        rf"\g<1>{image_uri}\2",
        source,
        count=1,
    )
    html = re.sub(
        r'(<div class="ava"><img src=")data:image/[^;]+;base64,[^"]+(" alt)',
        rf"\g<1>{image_uri}\2",
        html,
        count=1,
    )
    marker = '\n(function(){\n"use strict";\nPA.boot();'
    start = html.rfind(marker)
    if start < 0:
        raise ValueError("Could not locate the chat creative logic after the shared runtime")
    end = html.find("</script>", start)
    if end < 0:
        raise ValueError("Could not locate the end of the chat script")
    html = html[:start] + "\n" + chat_script(variant) + html[end:]
    return patch_shared_google_contract(html, variant["family"])


def main() -> None:
    apply_style_personas()
    for path in [PICK_SOURCE, CHAT_SOURCE, HERO_SOURCE, APP_ICON]:
        if not path.exists():
            raise SystemExit(f"Missing build input: {path}")
    for path in [ASSETS / v.get("image", "") for v in VARIANTS if v.get("image")]:
        if not path.exists():
            raise SystemExit(f"Missing creative image: {path}")
    for variant in VARIANTS:
        for _, image in variant.get("girls", []):
            if not (ASSETS / image).exists():
                raise SystemExit(f"Missing pick image: {ASSETS / image}")

    PREVIEW.mkdir(parents=True, exist_ok=True)
    PACKAGES.mkdir(parents=True, exist_ok=True)
    for stale_preview in PREVIEW.glob("*.html"):
        stale_preview.unlink()
    for stale_package in PACKAGES.glob("*-google.zip"):
        stale_package.unlink()
    pick_source = PICK_SOURCE.read_text(encoding="utf-8")
    chat_source = CHAT_SOURCE.read_text(encoding="utf-8")
    hero_source = HERO_SOURCE.read_text(encoding="utf-8")
    manifest = []

    for variant in VARIANTS:
        if variant["kind"] == "pick":
            html = build_pick(pick_source, variant)
        elif variant["kind"] == "chat":
            html = build_chat(chat_source, variant)
        else:
            html = build_hero(hero_source, variant)

        preview = PREVIEW / f"{variant['slug']}.html"
        preview.write_text(html, encoding="utf-8")
        package = PACKAGES / f"{variant['slug']}-google.zip"
        with ZipFile(package, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
            archive.writestr("index.html", html.encode("utf-8"))
        manifest.append(
            {
                "file": package.name,
                "preview": preview.name,
                "creative": variant["family"],
                "kind": variant["kind"],
                "characters": [name for name, _ in variant.get("girls", [])]
                or [variant.get("character", "")],
                "portraitStyles": [
                    {
                        "persona": PORTRAITS[key]["person"],
                        "style": PORTRAITS[key]["style"],
                        "styleId": PORTRAITS[key].get("id"),
                        "source": PORTRAITS[key].get("source", "api-style-catalog"),
                        "asset": PORTRAITS[key]["file"],
                    }
                    for key in variant["portraitKeys"]
                ],
                "store": STORE_URL,
            }
        )

    manifest_path = OUTPUT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Built {len(manifest)} Google creatives in {OUTPUT}")
    print(f"Individual packages: {PACKAGES}")
    print(f"HTML previews: {PREVIEW}")


if __name__ == "__main__":
    main()
