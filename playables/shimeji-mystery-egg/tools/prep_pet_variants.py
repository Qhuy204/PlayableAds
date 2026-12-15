"""Prepare the featured pets from local Shimeji catalog ZIPs (no credential needed)."""
import io
import json
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path, PurePosixPath

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
KEEP = (1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 22, 23, 24, 25)


def prepare(pet):
    pet_id = pet['id']
    dest = ROOT / 'src/assets/pets/featured' / str(pet_id)
    with zipfile.ZipFile(ROOT.parents[1] / 'tmp-catalog/zips' / f'{pet_id}.zip') as archive:
        frames = {}
        wanted = {f'{n}.png' for n in KEEP}
        for entry in archive.infolist():
            name = PurePosixPath(entry.filename).name
            if entry.is_dir() or name not in wanted:
                continue
            if name in frames:
                raise ValueError(f'{pet_id}: duplicate frame {name}')
            frames[name] = entry
        if frames.keys() != wanted:
            raise ValueError(f'{pet_id}: missing frames {sorted(wanted - frames.keys())}')
        dest.mkdir(parents=True, exist_ok=True)
        for n in KEEP:
            with Image.open(io.BytesIO(archive.read(frames[f'{n}.png']))) as frame:
                image = frame.convert('RGBA')
            image = image.resize((round(image.width * 256 / image.height), 256), Image.Resampling.LANCZOS)
            image.save(dest / f'{n}.webp', 'WEBP', quality=76, method=4)
    return f"{pet_id}: {pet['name']} ({sum((dest / f'{n}.webp').stat().st_size for n in KEEP)} bytes)"


if __name__ == '__main__':
    variants = json.loads(Path(__file__).with_name('pet-variants.json').read_text(encoding='utf-8'))
    pets = [pet for variant in variants for pet in variant['pets'].values()]
    if len({pet['id'] for pet in pets}) != len(pets):
        raise ValueError('Featured catalog IDs must be unique across variants')
    with ThreadPoolExecutor(max_workers=4) as workers:
        for result in workers.map(prepare, pets):
            print(result, flush=True)
