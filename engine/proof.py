"""Read measurements from local print files, not the gallery's cached metadata."""
from pathlib import Path
from functools import lru_cache
import pymupdf
from .pattern_studio import OUTPUTS_DIR, PRODUCT_SPECS
from .metadata_codec import read_implicit_metadata
from .explicit_detector import detect_explicit_mark


def asset(folder, name, suffix):
    base = (OUTPUTS_DIR / folder).resolve()
    path = (base / name).resolve()
    if path.parent != base or path.suffix.lower() != suffix or not path.is_file():
        raise ValueError('文件不存在')
    stat = path.stat()
    return path, stat.st_mtime_ns, stat.st_size


@lru_cache(maxsize=128)
def measure_pdf(key, product, requested):
    path = key[0]
    spec = next(s for s in PRODUCT_SPECS if s['key'] == product)
    target = requested or spec['bleed_mm']
    with pymupdf.open(path) as doc:
        p = doc[0]
        for name in ('TrimBox','BleedBox'):
            if doc.xref_get_key(p.xref, name)[0] == 'null':
                raise ValueError('缺少裁切或出血框')
        t,b = p.trimbox,p.bleedbox
        mm = lambda x: round(x*25.4/72,2)
        trim = [mm(t.width),mm(t.height)]
        sides = [mm(t.x0-b.x0),mm(t.y0-b.y0),mm(b.x1-t.x1),mm(b.y1-t.y1)]
        trim_ok = all(abs(val-spec[key])<=0.15 for val,key in zip(trim,('width_mm','height_mm')))
        images = p.get_image_info()
        im = max(images,key=lambda x:pymupdf.Rect(x['bbox']).get_area()) if images else None
        dpi = 0
        covers = False
        if im:
            rect = pymupdf.Rect(im['bbox'])
            dpi = min(im['width']*72/rect.width,im['height']*72/rect.height)
            covers = (rect+(-.4,-.4,.4,.4)).contains(b)
        bleed_ok = covers and all(abs(s-target)<=.15 for s in sides)
        return dict(trim=trim, sides=sides, bleed=target, trim_ok=trim_ok, bleed_ok=bleed_ok,
                    dpi=round(dpi,1), dpi_ok=dpi>=300, passed=bool(trim_ok and bleed_ok and dpi>=300),
                    width=mm(b.width),height=mm(b.height), ink=im.get('cs-name') if im else '')


@lru_cache(maxsize=64)
def inspect_art(key):
    meta = read_implicit_metadata(key[0])
    mark = detect_explicit_mark(key[0])
    return dict(explicit=bool(mark.get('has_explicit_mark')), implicit=bool(meta.get('has_implicit_mark')),
                producer=(meta.get('aigc') or {}).get('ContentProducer',''), sha256=meta.get('sha256',''))

