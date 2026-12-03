"""Makes "phone photos" of product labels whose every word is known, for testing "Read the label".

Three label backs (Chinese snack with a 營養標示 table, a vitamin C tube with a dose,
an English "Nutrition Facts" granola bag), each as an easy photo (slight tilt and blur)
and a hard one (more tilt, more blur, darker, uneven light). The exact text goes to
synthetic-truth.json. Windows fonts are needed.

Usage (from the project folder):
    .venv\\Scripts\\python.exe evaluation\\label-test\\make_label_photos.py <output folder>
"""
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

FONTS = "C:/Windows/Fonts/"
ZH, ZH_BOLD, EN, EN_BOLD = "msjh.ttc", "msjhbd.ttc", "arial.ttf", "arialbd.ttf"

LABELS = {
    "cookies": {
        "font": ZH, "bold": ZH_BOLD,
        "before": [
            ("品名：奶油夾心餅乾", 40, True),
            ("成分：小麥粉、砂糖、植物油（棕櫚油）、奶油、全脂奶粉、玉米澱粉、食鹽、膨脹劑（碳酸氫鈉）、香料", 26, False),
            ("過敏原資訊：本產品含有小麥、牛奶、大豆製品", 26, False),
        ],
        "table": {
            "title": "營養標示",
            "head": ["每一份量 30公克", "本包裝含 10份"],
            "columns": ["", "每份", "每100公克"],
            "rows": [
                ["熱量", "152大卡", "507大卡"], ["蛋白質", "2.1公克", "7.0公克"], ["脂肪", "7.5公克", "25.0公克"],
                ["飽和脂肪", "3.2公克", "10.7公克"], ["反式脂肪", "0公克", "0公克"], ["碳水化合物", "19.0公克", "63.3公克"],
                ["糖", "8.4公克", "28.0公克"], ["鈉", "95毫克", "317毫克"],
            ],
        },
        "after": [
            ("淨重：300公克", 28, False),
            ("有效日期：2027.03.18", 28, True),
            ("保存方式：請置於陰涼乾燥處，避免陽光直射", 26, False),
            ("製造商：大福食品股份有限公司", 26, False),
            ("地址：台中市西屯區工業一路88號", 26, False),
        ],
        "dates": ["2027.03.18"], "dose": [], "size": ["300公克"],
    },
    "vitamin": {
        "font": ZH, "bold": ZH_BOLD,
        "before": [
            ("維他命C 1000 發泡錠", 44, True),
            ("食用方法：每日1次，每次1錠，溶於200毫升冷開水中飲用", 28, False),
            ("注意事項：孕婦及哺乳期婦女請諮詢醫師後食用。請放置於兒童無法取得之處。", 26, False),
        ],
        "table": {
            "title": "營養標示",
            "head": ["每一份量 1錠（4公克）", "本包裝含 20份"],
            "columns": ["", "每份", "每100公克"],
            "rows": [
                ["熱量", "5大卡", "125大卡"], ["蛋白質", "0公克", "0公克"], ["脂肪", "0公克", "0公克"],
                ["碳水化合物", "1.2公克", "30.0公克"], ["糖", "0.6公克", "15.0公克"], ["鈉", "280毫克", "7000毫克"],
                ["維生素C", "1000毫克", "25000毫克"],
            ],
        },
        "after": [
            ("內容量：20錠", 28, False),
            ("有效日期：2027.08.05", 28, True),
        ],
        "dates": ["2027.08.05"], "dose": ["每日1次，每次1錠"], "size": ["20錠"],
    },
    "granola": {
        "font": EN, "bold": EN_BOLD,
        "before": [("Oat Crunch Granola", 44, True)],
        "table": {
            "title": "Nutrition Facts",
            "head": ["Serving size 1/2 cup (45g)", "Servings per container about 8"],
            "columns": ["", "Amount per serving", "% Daily Value"],
            "rows": [
                ["Calories", "190", ""], ["Total Fat", "6g", "8%"], ["Saturated Fat", "1g", "5%"],
                ["Trans Fat", "0g", ""], ["Cholesterol", "0mg", "0%"], ["Sodium", "85mg", "4%"],
                ["Total Carbohydrate", "31g", "11%"], ["Dietary Fiber", "4g", "14%"], ["Total Sugars", "9g", ""],
                ["Includes 7g Added Sugars", "", "14%"], ["Protein", "5g", ""],
            ],
        },
        "after": [
            ("INGREDIENTS: WHOLE GRAIN OATS, CANE SUGAR, SUNFLOWER OIL, ALMONDS, HONEY, SEA SALT, NATURAL FLAVOR.", 24, False),
            ("CONTAINS: ALMONDS. MAY CONTAIN PEANUTS AND MILK.", 24, True),
            ("BEST BY: 09 JUN 2027", 28, True),
            ("Net Wt 12 oz (340g)", 28, False),
        ],
        "dates": ["09 JUN 2027"], "dose": [], "size": ["12 oz (340g)"],
    },
}


def wrap(draw, text, font, width):
    """Breaks Chinese anywhere and English at spaces."""
    lines, line = [], ""
    pieces = text.split(" ") if text.isascii() else list(text)
    joiner = " " if text.isascii() else ""
    for piece in pieces:
        trial = f"{line}{joiner}{piece}" if line else piece
        if draw.textlength(trial, font=font) > width and line:
            lines.append(line)
            line = piece
        else:
            line = trial
    return lines + [line]


def draw_label(spec):
    width, margin = 1100, 50
    card = Image.new("RGB", (width, 1700), (252, 250, 244))
    draw = ImageDraw.Draw(card)
    y = margin

    def text_block(entries):
        nonlocal y
        for text, size, bold in entries:
            font = ImageFont.truetype(FONTS + (spec["bold"] if bold else spec["font"]), size)
            for line in wrap(draw, text, font, width - 2 * margin):
                draw.text((margin, y), line, font=font, fill=(30, 30, 30))
                y += int(size * 1.45)
            y += 8

    text_block(spec["before"])
    table = spec["table"]
    y += 10
    top = y
    title_font = ImageFont.truetype(FONTS + spec["bold"], 36)
    cell_font = ImageFont.truetype(FONTS + spec["font"], 27)
    draw.text((margin + 16, y + 8), table["title"], font=title_font, fill=(20, 20, 20))
    y += 60
    for line in table["head"]:
        draw.text((margin + 16, y), line, font=cell_font, fill=(30, 30, 30))
        y += 40
    columns = [margin + 16, margin + 470, margin + 760]
    draw.line((margin, y + 4, width - margin, y + 4), fill=(30, 30, 30), width=4)
    y += 14
    for x, name in zip(columns, table["columns"]):
        draw.text((x, y), name, font=cell_font, fill=(30, 30, 30))
    y += 42
    for row in table["rows"]:
        draw.line((margin, y, width - margin, y), fill=(90, 90, 90), width=1)
        for x, cell in zip(columns, row):
            draw.text((x, y + 6), cell, font=cell_font, fill=(30, 30, 30))
        y += 42
    draw.rectangle((margin, top, width - margin, y + 6), outline=(30, 30, 30), width=3)
    y += 30
    text_block(spec["after"])
    return card.crop((0, 0, width, y + margin))


def phone_photo(card, hard, seed):
    rng = random.Random(seed)
    photo = Image.new("RGB", (1536, 2048), (120, 110, 100))
    scale = 1300 / card.width
    card = card.resize((int(card.width * scale), int(card.height * scale)), Image.LANCZOS)
    card = card.rotate(rng.uniform(4, 7) if hard else rng.uniform(1, 2), expand=True, fillcolor=(120, 110, 100),
                       resample=Image.BICUBIC)
    photo.paste(card, ((photo.width - card.width) // 2, max(20, (photo.height - card.height) // 2)))
    photo = photo.filter(ImageFilter.GaussianBlur(1.6 if hard else 0.8))
    # Uneven light: darker towards one corner.
    shade = Image.linear_gradient("L").resize(photo.size).rotate(35 if hard else 0)
    dark = ImageEnhance.Brightness(photo).enhance(0.55 if hard else 0.85)
    photo = Image.composite(photo, dark, shade)
    noise = Image.effect_noise(photo.size, 18 if hard else 8).convert("RGB")
    return Image.blend(photo, noise, 0.06 if hard else 0.03)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    truth = {}
    for index, (name, spec) in enumerate(LABELS.items()):
        card = draw_label(spec)
        lines = [text for text, _, _ in spec["before"] + spec["after"]]
        table = spec["table"]
        for hard in (False, True):
            file = f"{name}-{'hard' if hard else 'easy'}.jpg"
            phone_photo(card, hard, index).save(out / file, quality=90)
            truth[file] = {"lines": lines, "table_title": table["title"], "table_head": table["head"],
                           "nutrition": table["rows"], "dates": spec["dates"], "dose": spec["dose"], "size": spec["size"]}
    (out / "synthetic-truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(truth)} photos in {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "evaluation/label-test/synthetic")
