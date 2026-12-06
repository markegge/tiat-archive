#!/usr/bin/env python
"""Extract app metadata from the captured service + Experience Builder config into app/data/meta.json:
field aliases, coded-value domains (state/county/CBSA/profile/bins), and the two filter widgets'
definitions (groups, fields, operators, option labels, hints) exactly as configured."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
svc = json.load(open(os.path.join(ROOT, 'raw/arcgis/services/Transportation_Cost_Burden_Census_Tracts/FeatureServer_0.pjson')))
exb = json.load(open(os.path.join(ROOT, 'raw/app_mirror/cdn/57/config.json')))
fields = {}
for f in svc['fields']:
    e = {'alias': f.get('alias'), 'type': f['type']}
    dom = f.get('domain')
    if dom and dom.get('type') == 'codedValue':
        e['domain'] = {str(cv['code']): cv['name'] for cv in dom['codedValues']}
    fields[f['name']] = e
filters = []
for wid in ['widget_666', 'widget_399']:  # Location first, as laid out in the sidebar
    for item in exb['widgets'][wid]['config']['filterItems']:
        parts = []
        for p in item['sqlExprObj']['parts']:
            vo = p['valueOptions']
            parts.append({
                'field': p['jimuFieldName'], 'operator': p['operator'],
                'label': p['askForValueOptions'].get('label') or fields[p['jimuFieldName']]['alias'],
                'hint': p['askForValueOptions'].get('hint'),
                'multiple': vo['sourceType'].startswith('MULTIPLE'),
                'options': [{'value': v['value'], 'label': v.get('alias') or v.get('label')}
                            for v in vo['value'] if v['value'] != '-empty-'],
            })
        filters.append({'name': item['name'], 'icon': item.get('icon', {}).get('properties', {}).get('originalName'),
                        'logicalOperator': item['sqlExprObj'].get('logicalOperator', 'AND'),
                        'enabledByDefault': item.get('autoApplyWhenWidgetOpen', False), 'parts': parts})
json.dump({'source': 'raw/arcgis/.../FeatureServer_0.pjson + raw/app_mirror/cdn/57/config.json (widgets 666, 399)',
           'fields': fields, 'filters': filters}, open(os.path.join(ROOT, 'app/data/meta.json'), 'w'), separators=(',', ':'))
print(len(fields), 'fields;', [(f['name'], len(f['parts'])) for f in filters])
