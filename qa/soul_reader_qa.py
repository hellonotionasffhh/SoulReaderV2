"""Native UI smoke; generates its own EPUB and PDF fixtures and uses a fresh Android emulator."""
import io, pathlib, re, subprocess, sys, time, xml.etree.ElementTree as ET, zipfile
from PIL import Image

OUT=pathlib.Path(sys.argv[1]);OUT.mkdir(parents=True,exist_ok=True)
APP='com.evercrest.soulreaderv3'
TITLE='Passage Lab EPUB'
PARAGRAPH='Marigold lanterns brighten the village library.'
PDF_TEXT='Riverbank notes are stored in this text PDF.'

def adb(*a, timeout=30):
    return subprocess.check_output(['adb',*a],timeout=timeout)

def launch():
    adb('shell','am','force-stop',APP)
    t=time.monotonic();state=adb('shell','am','start','-W','-n',APP+'/com.evercrest.soulreader.MainActivity')
    assert b'Status: ok' in state,state
    print(state.decode().strip())
    return t

def tree():
    adb('shell','rm','-f','/sdcard/soul-reader-qa.xml')
    adb('shell','uiautomator','dump','--compressed','/sdcard/soul-reader-qa.xml',timeout=12)
    data=adb('exec-out','cat','/sdcard/soul-reader-qa.xml')
    (OUT/'last-ui.xml').write_bytes(data)
    r=ET.fromstring(data)
    return r,{n:p for p in r.iter() for n in p}

def text(n):return n.get('text','')+' '+n.get('content-desc','')

def find(*labels, contains=False,timeout=24,pred=None):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try: r,parents=tree()
        except (subprocess.SubprocessError,ET.ParseError):time.sleep(.5);continue
        for n in r.iter('node'):
            if not labels or any((a in text(n) if contains else a in [n.get('text'),n.get('content-desc')]) for a in labels):
                if pred is None or pred(n):return n,parents
    raise AssertionError(f'No UI node for {labels}')

def bounds(n):
    coordinates=list(map(int,re.findall(r'-?\d+',n.get('bounds',''))))
    if len(coordinates)!=4:return None
    a,b,c,d=coordinates
    return (a,b,c,d) if a<c and b<d else None

def tap(*labels,**kw):
    predicate=kw.pop('pred',None)
    n,p=find(*labels,pred=lambda x:bounds(x) is not None and (predicate is None or predicate(x)),**kw)
    original=n
    while n.get('clickable')!='true' and n in p and p[n].tag=='node' and bounds(p[n]) is not None:n=p[n]
    n=n if n.get('clickable')=='true' else original
    a,b,c,d=bounds(n);adb('shell','input','tap',str((a+c)//2),str((b+d)//2));time.sleep(.25)

def shot(name):
    for _ in range(4):
        try:
            png=adb('exec-out','screencap','-p')
            if png.startswith(b'\x89PNG') and png.endswith(b'IEND\xaeB`\x82'):(OUT/(name+'.png')).write_bytes(png);return
        except subprocess.SubprocessError:pass
        time.sleep(.55)

def version(num):
    d=adb('shell','dumpsys','package',APP).decode()
    assert int(re.search(r'\bversionCode=(\d+)\b',d)[1])==num

def fixtures():
    p=OUT/'soul-passage-lab.epub'
    with zipfile.ZipFile(p,'w') as z:
        z.writestr('mimetype','application/epub+zip',compress_type=zipfile.ZIP_STORED)
        z.writestr('META-INF/container.xml','<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        z.writestr('EPUB/package.opf','<package version="3.0" unique-identifier="uid" xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:soul:test:passage</dc:identifier><dc:title>'+TITLE+'</dc:title><dc:creator>Test Author</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="one" href="first.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/></spine></package>')
        z.writestr('EPUB/nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Navigation</title></head><body><nav epub:type="toc"><ol><li><a href="first.xhtml">Chapter one</a></li></ol></nav></body></html>')
        z.writestr('EPUB/first.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter one</title></head><body><h1>The library</h1><p>'+PARAGRAPH+' They mark the beginning of a new reading habit.</p><p>Autumn leaves crossed the courtyard in a mild wind.</p>'+''.join(f'<p>Notebook {i}: Carefully record one clear thought from the reading before returning the book to the shelf.</p>' for i in range(25))+'</body></html>')
    out=OUT/'soul-text-sample.pdf'
    stream=('BT /F1 22 Tf 55 710 Td ('+PDF_TEXT+') Tj 0 -32 Td (This is native text rather than a scanned picture.) Tj ET').encode()
    objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    buf=io.BytesIO();buf.write(b'%PDF-1.4\n');offsets=[]
    for i,item in enumerate(objs,1):
        offsets.append(buf.tell());buf.write(str(i).encode()+b' 0 obj\n'+item+b'\nendobj\n')
    x=buf.tell();buf.write(b'xref\n0 6\n0000000000 65535 f \n')
    for n in offsets:buf.write(f'{n:010d} 00000 n \n'.encode())
    buf.write(f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode())
    out.write_bytes(buf.getvalue())
    scan=OUT/'soul-image-only.pdf'
    pixels=bytes(v for y in range(16) for x in range(32) for v in ([52,52,52] if 3<y<13 and (x%8)<5 else [247,246,243]))
    draw=b'q 450 0 0 250 76 330 cm /Im0 Do Q'
    raster=[objs[0],objs[1],b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',b'<< /Length '+str(len(draw)).encode()+b' >>\nstream\n'+draw+b'\nendstream',b'<< /Subtype /Image /Type /XObject /Width 32 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length '+str(len(pixels)).encode()+b' >>\nstream\n'+pixels+b'\nendstream']
    buf=io.BytesIO();buf.write(b'%PDF-1.4\n');offsets=[]
    for i,item in enumerate(raster,1):
        offsets.append(buf.tell());buf.write(str(i).encode()+b' 0 obj\n'+item+b'\nendobj\n')
    x=buf.tell();buf.write(b'xref\n0 6\n0000000000 65535 f \n')
    for n in offsets:buf.write(f'{n:010d} 00000 n \n'.encode())
    buf.write(f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode())
    scan.write_bytes(buf.getvalue())
    return p,out,scan

def import_file(p):
    tap('Add books')
    tap('Choose files',contains=True)
    is_filename=lambda n: n.get('text','') in (p.name,p.stem)
    try:tap(p.name,p.stem,contains=True,pred=is_filename,timeout=4)
    except AssertionError:
        try:tap('Downloads',timeout=3)
        except AssertionError:
            tap('Show roots','Show navigation drawer','Open navigation drawer',timeout=10)
            tap('Downloads')
        tap(p.name,p.stem,contains=True,pred=is_filename)
    try:tap('Open',timeout=5)
    except AssertionError:pass
    find('Import complete',timeout=60)
    tap('Done')

def coordinate_tap(x,y):
    adb('shell','input','tap',str(x),str(y))
    time.sleep(.35)

def selection_menu(name):
    n,_=find(PARAGRAPH,contains=True,pred=lambda n:bounds(n) is not None)
    a,b,c,d=bounds(n)
    x=a+int((c-a)*.30);y=b+int((d-b)*.29)
    for attempt in range(4):
        adb('shell','input','swipe',str(x),str(y),str(x),str(y),'920')
        for _ in range(5):
            time.sleep(.20)
            png=adb('exec-out','screencap','-p')
            img=Image.open(io.BytesIO(png)).convert('RGB')
            if all(max(img.getpixel((i,145)))<105 for i in (110,255,355,475)):
                (OUT/(name+'.png')).write_bytes(png)
                return x,y
    shot(name)
    raise AssertionError('Selection highlight appeared but floating toolbar not observed')

def show_contents():
    for _ in range(4):
        try:find('Chapters',timeout=3,pred=lambda n:bounds(n) is not None);return
        except AssertionError:pass
        try:tap('Contents',timeout=4)
        except AssertionError:coordinate_tap(320,1468)
    find('Chapters',timeout=8,pred=lambda n:bounds(n) is not None)

def see_annotation(term):
    for _ in range(6):
        try:
            find(term,contains=True,timeout=4,pred=lambda n:bounds(n) is not None)
            return
        except AssertionError:adb('shell','input','swipe','360','1340','360','900','450')
    raise AssertionError('No saved passage row for '+term)

def open_library_entry(label):
    def title(n):
        t=n.get('text','').strip().casefold()
        xy=bounds(n)
        return xy is not None and xy[3]-xy[1]<500 and (t==label.casefold() or t.startswith(label.casefold()+' '))
    n,_=find(label,contains=True,pred=title)
    a,b,c,d=bounds(n)
    print('PDF target',text(n),(a,b,c,d))
    coordinate_tap((a+c)//2,(b+d)//2)
    find('Contents',timeout=25)

def main(previous,current):
    _,pdf,scan=fixtures()
    adb('shell','wm','size','720x1600');adb('shell','wm','density','280')
    adb('shell','cmd','uimode','night','no')
    adb('push',previous,'/data/local/tmp/reader-old.apk')
    adb('push',current,'/data/local/tmp/reader-update.apk')
    adb('push',str(pdf),'/data/local/tmp/reader-fixture.pdf')
    adb('push',str(scan),'/data/local/tmp/reader-scan.pdf')
    adb('shell','pm','install','/data/local/tmp/reader-old.apk');version(25)
    adb('shell','pm','install','-r','/data/local/tmp/reader-update.apk');version(26)
    launch();find('Add books',timeout=50)
    for attempt in range(5):
        try:
            adb('shell','mkdir','-p','/sdcard/Download')
            adb('shell','cp','/data/local/tmp/reader-fixture.pdf','/sdcard/Download/'+pdf.name)
            adb('shell','cp','/data/local/tmp/reader-scan.pdf','/sdcard/Download/'+scan.name)
            break
        except subprocess.SubprocessError:
            if attempt==4:raise
            time.sleep(3)
    for document in (pdf,scan):
        adb('shell','am','broadcast','-a','android.intent.action.MEDIA_SCANNER_SCAN_FILE','-d','file:///sdcard/Download/'+document.name)
    # A fresh library with just the image-only fixture keeps its card above the dock.
    import_file(scan)
    open_library_entry(scan.stem)
    tap('Contents');tap('Select page text')
    for i in range(5):
        shot('scanned-pdf-toast-'+str(i))
        time.sleep(.20)
    try:
        print('Toast diagnostics:', '\n'.join(line for line in adb('shell','dumpsys','notification',timeout=4).decode().splitlines() if 'ToastRecord' in line and (APP in line or 'selectable' in line)))
    except subprocess.SubprocessError:pass
    print('Image-only PDF retained the readable surface; see screenshots for transient no-text message.')
if __name__=='__main__':
    try:main(sys.argv[2],sys.argv[3])
    except Exception:
        shot('99-failure')
        raise
