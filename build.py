#!/usr/bin/env python3
"""build.py - bake src/template.js + assets/atlas.{png,json} + src/animations.json into one arijit.js"""
import base64, json, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
t = open('src/template.js').read()
atlas = open('assets/atlas.json').read()
png = base64.b64encode(open('assets/atlas.png', 'rb').read()).decode()
anims = json.dumps({k: v for k, v in json.load(open('src/animations.json')).items() if k != '_help'}, separators=(',', ':'))
t = t.replace('/*ATLAS*/', atlas).replace('/*ATLAS_URL*/', 'data:image/png;base64,' + png).replace('/*ANIMS*/', anims)
open('arijit.js', 'w').write(t); print('arijit.js', len(t) // 1024, 'KB')
