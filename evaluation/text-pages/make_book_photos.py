"""Makes the two "phone photos" of A4 book pages used in section 5 of results-2026-11-22.md.

An A4 page at 300 dpi with 11-point print (English in Georgia, 繁體中文 in 標楷體), placed in
a 3000x4000 portrait photo, turned 1.2 degrees, softly blurred, darkened a little and
given some noise, like a page photographed with a phone. The correct text goes to
book-truth.json. Windows fonts are needed.

Usage (from the project folder):
    .venv\\Scripts\\python.exe evaluation\\text-pages\\make_book_photos.py <output folder>
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

EN = ("The little fox woke up early on Saturday morning. The sky was grey and the grass was wet, "
      "but she did not mind at all. Today was the day of the river picnic. She packed two apples, "
      "a piece of bread, some cheese and a small bottle of water into her basket. On the way she "
      "met the duck, who was carrying a blue umbrella and a book about stars. Together they walked "
      "along the path, past the old mill and over the wooden bridge. When they reached the river, "
      "the sun came out from behind the clouds and the water began to sparkle. They sat on a flat "
      "rock, shared their food and talked about the stars until the evening came.")
ZH = ("小狐狸星期六一大早就起床了。天空灰灰的，草地也濕濕的，可是她一點也不在意。今天是河邊野餐的日子。"
      "她把兩顆蘋果、一塊麵包、一些起司和一小瓶水放進籃子裡。在路上，她遇見了小鴨子，小鴨子拿著一把藍色的雨傘"
      "和一本關於星星的書。他們一起沿著小路走，經過老磨坊，走過木頭橋。到了河邊，太陽從雲後面出來，河水閃閃發亮。"
      "他們坐在一塊平平的石頭上，一起分享食物，聊著星星，一直到傍晚。")


def wrap(draw, text, font, width, chinese):
    lines, line = [], ""
    for piece in (list(text) if chinese else text.split(" ")):
        trial = line + piece if chinese else f"{line} {piece}".strip()
        if draw.textlength(trial, font=font) > width:
            lines.append(line)
            line = piece
        else:
            line = trial
    return lines + [line]


def page(text, font_file, size, chinese):
    img = Image.new("L", (2480, 3508), 250)
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(font_file, size)
    lines = wrap(draw, text, font, 2480 - 2 * 300, chinese)
    y = 350
    for line in lines:
        draw.text((300, y), line, font=font, fill=30)
        y += int(size * 1.6)
    return img, "\n".join(lines)


def phone_photo(pg):
    photo = Image.new("L", (3000, 4000), 120)
    turned = pg.resize((int(2480 * 1.03), int(3508 * 1.03))).rotate(1.2, expand=True, fillcolor=120)
    photo.paste(turned, ((3000 - turned.width) // 2, (4000 - turned.height) // 2))
    photo = photo.filter(ImageFilter.GaussianBlur(1.2))
    photo = Image.blend(photo, Image.eval(photo, lambda v: int(v * 0.75)), 0.35)
    photo = Image.blend(photo, Image.effect_noise(photo.size, 12), 0.06)
    return photo.convert("RGB")


def main(out):
    truth = {}
    for name, text, font, size, chinese in [
        ("book-en", EN, "C:/Windows/Fonts/georgia.ttf", 46, False),
        ("book-zh", ZH, "C:/Windows/Fonts/kaiu.ttf", 50, True),
    ]:
        pg, lines = page(text, font, size, chinese)
        phone_photo(pg).save(f"{out}/{name}-photo.jpg", quality=90)
        truth[f"{name}-photo.jpg"] = lines
    with open(f"{out}/book-truth.json", "w", encoding="utf-8") as file:
        json.dump(truth, file, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
