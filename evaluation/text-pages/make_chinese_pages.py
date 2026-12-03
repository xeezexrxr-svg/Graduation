"""Makes harder Chinese "phone photos of a page" for testing Read a page, with the exact text.

The same school-trip passage in Traditional (黑體 微軟正黑, 明體 細明體, 楷體 標楷體) and
Simplified (黑体 微软雅黑, 宋体, 楷体), plus a line of look-alike characters and a medicine
line. Each page as an easy photo (34 px print, slight tilt) and a hard one (26 px print,
more tilt, blur, uneven light, noise, a little perspective). Truth: chinese-truth.json.
Windows fonts are needed.

Usage (from the project folder):
    .venv\\Scripts\\python.exe evaluation\\text-pages\\make_chinese_pages.py evaluation\\text-pages\\chinese
"""
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

FONTS = "C:/Windows/Fonts/"
TRADITIONAL = [
    "校外教學",
    "今天早上，老師帶我們到公園觀察小鳥。天空很藍，太陽暖暖的，大家都很興奮。我們先在樹下休息，"
    "再沿著小河慢慢走。河邊有一隻烏鴉停在石頭上，還有幾隻白鷺在水裡找魚吃。",
    "老師說，觀察的時候要安靜，不可以大聲說話，也不能丟垃圾。中午我們在草地上吃便當，我帶了飯糰、"
    "蘋果和一瓶水。吃完以後，大家把垃圾收好，放進回收桶。",
    "下午三點，我們準時回到學校。這次戶外教學讓我學到很多，也讓我更喜歡大自然。",
    "易混淆的字：己已巳、未末、土士、戊戌戍、日曰、人入、大太犬、天夭、候侯、鳥烏、准淮、撥潑。",
    "用法：每日三次，每次一錠，飯後服用。有效期限：2027年5月18日。",
]
SIMPLIFIED = [
    "校外教学",
    "今天早上，老师带我们到公园观察小鸟。天空很蓝，太阳暖暖的，大家都很兴奋。我们先在树下休息，"
    "再沿着小河慢慢走。河边有一只乌鸦停在石头上，还有几只白鹭在水里找鱼吃。",
    "老师说，观察的时候要安静，不可以大声说话，也不能丢垃圾。中午我们在草地上吃便当，我带了饭团、"
    "苹果和一瓶水。吃完以后，大家把垃圾收好，放进回收桶。",
    "下午三点，我们准时回到学校。这次户外教学让我学到很多，也让我更喜欢大自然。",
    "易混淆的字：己已巳、未末、土士、戊戌戍、日曰、人入、大太犬、天夭、候侯、鸟乌、准淮、拨泼。",
    "用法：每日三次，每次一片，饭后服用。有效期限：2027年5月18日。",
]
PAGES = {
    "trad-hei": (TRADITIONAL, "msjh.ttc"), "trad-ming": (TRADITIONAL, "mingliu.ttc"), "trad-kai": (TRADITIONAL, "kaiu.ttf"),
    "simp-hei": (SIMPLIFIED, "msyh.ttc"), "simp-song": (SIMPLIFIED, "simsun.ttc"), "simp-kai": (SIMPLIFIED, "simkai.ttf"),
}


def draw_page(paragraphs, font_file, size):
    width, margin = 1240, 90
    page = Image.new("RGB", (width, 1754), (250, 248, 242))
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(FONTS + font_file, size)
    title = ImageFont.truetype(FONTS + font_file, int(size * 1.5))
    y, lines = margin, []
    for index, text in enumerate(paragraphs):
        use = title if index == 0 else font
        line = ""
        for char in text:
            if draw.textlength(line + char, font=use) > width - 2 * margin:
                lines.append(line)
                draw.text((margin, y), line, font=use, fill=(25, 25, 25))
                y += int(use.size * 1.7)
                line = char
            else:
                line += char
        lines.append(line)
        draw.text((margin, y), line, font=use, fill=(25, 25, 25))
        y += int(use.size * 1.7) + int(size * 0.8)
    return page.crop((0, 0, width, min(1754, y + margin))), lines


def phone_photo(page, hard, seed):
    rng = random.Random(seed)
    photo = Image.new("RGB", (1536, 2048), (110, 100, 92))
    scale = 1350 / page.width
    page = page.resize((int(page.width * scale), int(page.height * scale)), Image.LANCZOS)
    if hard:  # a little perspective: the top edge slightly narrower
        w, h = page.size
        squeeze = int(w * 0.03)
        page = page.transform((w, h), Image.QUAD, (-squeeze, 0, 0, h, w, h, w + squeeze, 0), Image.BICUBIC,
                              fillcolor=(110, 100, 92))
    page = page.rotate(rng.uniform(2.5, 4) * rng.choice((-1, 1)) if hard else rng.uniform(0.5, 1.5), expand=True,
                       fillcolor=(110, 100, 92), resample=Image.BICUBIC)
    photo.paste(page, ((photo.width - page.width) // 2, max(30, (photo.height - page.height) // 2)))
    photo = photo.filter(ImageFilter.GaussianBlur(1.3 if hard else 0.6))
    shade = Image.linear_gradient("L").resize(photo.size).rotate(25 if hard else 0)
    photo = Image.composite(photo, ImageEnhance.Brightness(photo).enhance(0.6 if hard else 0.88), shade)
    noise = Image.effect_noise(photo.size, 16 if hard else 6).convert("RGB")
    return Image.blend(photo, noise, 0.06 if hard else 0.02)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    truth = {}
    for index, (name, (paragraphs, font_file)) in enumerate(PAGES.items()):
        for hard in (False, True):
            page, _ = draw_page(paragraphs, font_file, 26 if hard else 34)
            file = f"{name}-{'hard' if hard else 'easy'}.jpg"
            phone_photo(page, hard, index).save(out / file, quality=88)
            truth[file] = "\n".join(paragraphs)
    (out / "chinese-truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"{len(truth)} photos in {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "evaluation/text-pages/chinese")
