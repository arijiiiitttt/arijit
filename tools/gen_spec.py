#!/usr/bin/env python3
"""gen_spec.py - atlas.json: name -> source frame. Only the white-background sheets 14-21 are used.
   a = sheet14 (run), b = sheet15 (run gestures), c = sheet16 (dance), d = sheet17 (dance), e = sheet18 (sleep),
   f = sheet19 (think/laptop), g = sheet20 (laptop hops), h = sheet21 (faces)."""
import json, os
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NEW = {'sheet14': 'a', 'sheet15': 'b', 'sheet16': 'c', 'sheet17': 'd', 'sheet18': 'e', 'sheet19': 'f', 'sheet20': 'g', 'sheet21': 'h', 'sheet22': 'i', 'sheet23': 'j', 'sheet24': 'k', 'sheet25': 'l', 'sheet26': 'm', 'sheet27': 'n'}
SKIP = {('sheet15', 29), ('sheet21', 29), ('sheet25', 19), ('sheet25', 29), ('sheet27', 29)}   # sparkle marks / merged double frame          # AI sparkle mark drawn on these two
BODY = 0.97                                        # one pixel size for every sheet: standing figure ~132px -> 128
FACE_H = 54
spec = {}
for sh, pre in NEW.items():
    idx = json.load(open(f'frames/{sh}/_index.json'))['frames']
    for e in idx:
        i = e['id']
        if (sh, i) in SKIP: continue
        sc = round(FACE_H / e['h'], 4) if sh == 'sheet21' else BODY
        spec[f'{pre}{i:02d}'] = dict(sheet=sh, idx=i, scale=sc)
for _n, _e in spec.items():
    if _n[0] in 'ijmn' or (_n[0] == 'j'): _e['anchor'] = 'upper'
spec['e22']['clean'] = 'gray_left'                 # sleeping on the bag: drop the pale pillow blob behind it, keep the bag
FACES_H = {'face_happy': 0, 'face_laugh': 1, 'face_wink': 2, 'face_calm': 3, 'face_determined': 4, 'face_grumpy': 5, 'face_shout': 6,
           'face_angry': 7, 'face_sad': 8, 'face_cry': 9, 'face_sob': 10, 'face_shock': 11, 'face_scared': 12, 'face_surprised': 13,
           'face_skeptic': 14, 'face_sad2': 15, 'face_think2': 16, 'face_dizzy': 17, 'face_blush': 18, 'face_smirk': 19, 'face_grin': 20,
           'face_grimace': 21, 'face_scared2': 22, 'face_bored': 23, 'face_smug': 24, 'face_worried': 25, 'face_stars': 26, 'face_sob2': 27,
           'face_sick': 28, 'face_think': 14, 'face_confused': 25, 'face_tongue': 20}
for n, i in FACES_H.items(): spec[n] = dict(spec[f'h{i:02d}'])
spec['dog'] = dict(sheet='sheet10', idx=17, flip=0, scale=1.95)     # the dog still comes from the small sheet10 (cut with tools/segment.py sheets/sheet10.png)
json.dump(dict(target_h=128, frames=spec), open('atlas.json', 'w'), indent=1)
print(len(spec), 'frames mapped')
