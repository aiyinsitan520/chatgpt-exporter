from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
import hashlib,re
base=Path('upstream.js').read_text(encoding='utf-8')
if hashlib.sha256(Path('upstream.js').read_bytes()).hexdigest() != '87258a558dd8e29f0f6e1d9c09b1eb2d7106a0312a378b6cff84e15d230dec38':
    raise ValueError('Check upstream compatibility before changing the pinned version.')
base=re.sub(r'(?m)^(// @name[^\n]*?)ChatGPT Exporter$',r'\1ChatGPT Exporter · Folder Edition',base)
base=base.replace('@namespace          pionxzh','@namespace          local.chat.folder').replace('2.44.0\n// @author','2.44.0.7\n// @author').replace('@author             pionxzh','@author             pionxzh + local folder edition')
base=base.replace('// ==/UserScript==','// @updateURL          none\n// @downloadURL        none\n// ==/UserScript==\n\n/*\n'+Path('LICENSE').read_text(encoding='utf-8')+'*/')
# Keep the original batch exporter untouched. Only folder saves use a scoped image cache.
def patch_once(text, anchor, replacement):
    if text.count(anchor) != 1:
        raise ValueError('Unexpected upstream or module layout: ' + anchor)
    return text.replace(anchor, replacement)

base=patch_once(base, 'function fetchImage(src, conversationId, messageId, dotRoomId) {',
                'function fetchImage(src, conversationId, messageId, dotRoomId, folderScope = "") {')
base=patch_once(base, 'const cacheKey = isSandbox ?', 'const cacheKey = folderScope + (isSandbox ?')
base=patch_once(base, ' : src;\n\t\tconst cached = await getCachedImage(cacheKey);',
                ' : src);\n\t\tconst cached = await getCachedImage(cacheKey);')
# An export-time clock in upstream HTML would turn an unchanged save into a conflict.
base=patch_once(base, 'function conversationToHtml(conversation, avatar, metaList) {',
                'function conversationToHtml(conversation, avatar, metaList, archiveDate) {')
base=patch_once(base, 'const date = dateStr();\n\t\tconst time = new Date().toISOString();',
                'const date = dateStr(archiveDate);\n\t\tconst time = (archiveDate ?? new Date()).toISOString();')
base=patch_once(base, 'const theme = getColorScheme();', "const theme = archiveDate ? 'light' : getColorScheme();")
addon=Path('folder.js').read_text(encoding='utf-8')
for module in ('panel.js','sync.js','history.js','archive.js','incremental.js'):
    code=Path(module).read_text(encoding='utf-8').strip()
    if module=='panel.js':
        styles=Path('panel.css').read_text(encoding='utf-8').strip()
        if '`' in styles or '${' in styles: raise ValueError('Styles must be plain CSS')
        code=patch_once(code,'/* @include panel.css */',styles)
    addon=patch_once(addon,'    // @include '+module, '\n'.join('    '+line if line else '' for line in code.splitlines()))
base=patch_once(base, '})(window, window.JSZip);',addon+'\n})(window, window.JSZip);')
Path('ChatGPT-Folder.user.js').write_bytes(base.encode('utf-8'))
