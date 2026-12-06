"""Bundle the game into one self-contained HTML file (fonts, styles and scripts inlined) for playing in a browser."""
import base64, re, sys, pathlib
A = pathlib.Path(__file__).resolve().parent.parent / 'app/src/main/assets'
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'football-manager.html')
css = (A / 'style.css').read_text()
def font(m):
    data = base64.b64encode((A / m.group(1)).read_bytes()).decode()
    return "url(data:font/woff2;base64," + data + ")"
css = re.sub(r"url\('(fonts/[^']+)'\)", font, css)
html = (A / 'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>')
def script(m):
    return '<script>\n' + (A / m.group(1)).read_text() + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', script, html)
assert 'src="js/' not in html
out.write_text(html)
print(out, len(html) // 1024, 'KB')
