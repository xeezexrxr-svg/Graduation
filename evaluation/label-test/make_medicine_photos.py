"""Makes "phone photos" of medicine labels (made-up product names) with known text, for testing
doses in Read the label. Each label as an easy and a hard photo (more tilt, blur, dark, uneven
light). Truth: medicine/medicine-truth.json (all text, the doses and the dates).

Usage (from the project folder):
    .venv\\Scripts\\python.exe evaluation\\label-test\\make_medicine_photos.py evaluation\\label-test\\medicine
"""
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

FONTS = "C:/Windows/Fonts/"
LABELS = {
    "cold-tablets": ("msjh.ttc", "msjhbd.ttc", [
        ("清安感冒錠", 46, True),
        ("成分：每錠含 Acetaminophen 500 mg、Chlorpheniramine Maleate 2 mg、Phenylephrine HCl 5 mg", 26, False),
        ("適應症：緩解感冒之各種症狀（喉嚨痛、發燒、頭痛、鼻塞、流鼻水）", 26, False),
        ("用法用量：成人及12歲以上兒童：每次1錠，每日3次，需間隔4小時以上。6至12歲兒童：每次半錠，每日3次。", 28, True),
        ("警語：每日不得超過4錠。服藥期間避免飲酒。肝病患者請先諮詢醫師。可能引起嗜睡，服藥後請勿開車。", 26, False),
        ("包裝：10錠/盒", 26, False),
        ("有效期限：2027.11.30　批號：A2351", 28, True),
    ], ["2027.11.30"], ["每次1錠，每日3次", "每次半錠，每日3次", "每日不得超過4錠"]),
    "drug-facts": ("arial.ttf", "arialbd.ttf", [
        ("Drug Facts", 46, True),
        ("Active ingredient (in each tablet): Ibuprofen 200 mg", 28, False),
        ("Purpose: Pain reliever / fever reducer", 26, False),
        ("Directions: adults and children 12 years and over: take 1 tablet every 4 to 6 hours while symptoms persist.", 28, True),
        ("Do not take more than 6 tablets in 24 hours unless directed by a doctor. Children under 12 years: ask a doctor.", 28, True),
        ("Warnings: Allergy alert: ibuprofen may cause a severe allergic reaction. Stop use and ask a doctor if you have stomach pain.", 26, False),
        ("Keep out of reach of children.", 26, False),
        ("EXP 08/2027   LOT 4KJ392", 28, True),
    ], ["08/2027"], ["1 tablet every 4 to 6 hours", "6 tablets in 24 hours"]),
    "cough-syrup": ("msyh.ttc", "msyhbd.ttc", [
        ("宁咳止咳口服溶液", 46, True),
        ("规格：每瓶装100毫升", 26, False),
        ("用法用量：口服。成人一次5~10毫升，一日3次，服时振摇。", 28, True),
        ("注意事项：孕妇及哺乳期妇女慎用。服药期间忌烟、酒及辛辣食物。", 26, False),
        ("贮藏：密封，置阴凉处。", 26, False),
        ("有效期至：2026-09", 28, True),
    ], ["2026-09"], ["一次5~10毫升，一日3次"]),
    "child-syrup": ("msjh.ttc", "msjhbd.ttc", [
        ("小安退燒糖漿", 46, True),
        ("成分：每5毫升含 Acetaminophen 160 mg", 26, False),
        ("用法用量（依年齡）：", 28, True),
        ("2至5歲：每次2.5毫升", 28, False),
        ("6至11歲：每次5毫升", 28, False),
        ("12歲以上：每次10毫升", 28, False),
        ("每4至6小時服用一次，每日最多4次。2歲以下請諮詢醫師。", 28, True),
        ("有效期限：2026.08.15", 28, True),
    ], ["2026.08.15"], ["每次2.5毫升", "每次5毫升", "每次10毫升", "每日最多4次"]),
}


def wrap(draw, text, font, width):
    lines, line = [], ""
    for piece in (text.split(" ") if text.isascii() else list(text)):
        trial = (f"{line} {piece}".strip() if text.isascii() else line + piece)
        if draw.textlength(trial, font=font) > width and line:
            lines.append(line)
            line = piece
        else:
            line = trial
    return lines + [line]


def draw_label(font_file, bold_file, entries):
    width, margin = 1100, 55
    card = Image.new("RGB", (width, 1600), (252, 252, 248))
    draw = ImageDraw.Draw(card)
    y = margin
    for text, size, bold in entries:
        font = ImageFont.truetype(FONTS + (bold_file if bold else font_file), size)
        for line in wrap(draw, text, font, width - 2 * margin):
            draw.text((margin, y), line, font=font, fill=(25, 25, 30))
            y += int(size * 1.5)
        y += 10
    return card.crop((0, 0, width, y + margin))


def phone_photo(card, hard, seed):
    rng = random.Random(seed)
    photo = Image.new("RGB", (1536, 2048), (95, 110, 125))
    scale = 1300 / card.width
    card = card.resize((int(card.width * scale), int(card.height * scale)), Image.LANCZOS)
    card = card.rotate(rng.uniform(3, 5) * rng.choice((-1, 1)) if hard else rng.uniform(0.5, 1.5), expand=True,
                       fillcolor=(95, 110, 125), resample=Image.BICUBIC)
    photo.paste(card, ((photo.width - card.width) // 2, max(30, (photo.height - card.height) // 2)))
    photo = photo.filter(ImageFilter.GaussianBlur(1.4 if hard else 0.7))
    shade = Image.linear_gradient("L").resize(photo.size).rotate(30 if hard else 0)
    photo = Image.composite(photo, ImageEnhance.Brightness(photo).enhance(0.58 if hard else 0.88), shade)
    noise = Image.effect_noise(photo.size, 16 if hard else 6).convert("RGB")
    return Image.blend(photo, noise, 0.06 if hard else 0.02)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    truth = {}
    for index, (name, (font, bold, entries, dates, doses)) in enumerate(LABELS.items()):
        card = draw_label(font, bold, entries)
        for hard in (False, True):
            file = f"{name}-{'hard' if hard else 'easy'}.jpg"
            phone_photo(card, hard, index).save(out / file, quality=88)
            truth[file] = {"text": "\n".join(text for text, _, _ in entries), "dates": dates, "doses": doses}
    (out / "medicine-truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"{len(truth)} photos in {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "evaluation/label-test/medicine")
