"""Offline smoke tests against a local Vite production preview."""
import os
import subprocess
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import docx
import openpyxl
import pptx
from docx.shared import RGBColor
from openpyxl.styles import Alignment, PatternFill
from PIL import Image
from playwright.sync_api import sync_playwright
from pptx.util import Inches, Pt
from reportlab.pdfgen.canvas import Canvas


def documents(folder):
    img = folder / "pixel.png"
    Image.new("RGB", (160, 80), "#73ae98").save(img)
    d = docx.Document()
    d.sections[0].header.paragraphs[0].text = "Cabecera"
    d.add_heading("Informe mensual", 1)
    d.add_paragraph().add_run("Párrafo rojo").font.color.rgb = RGBColor(255, 0, 0)
    d.add_picture(str(img))
    d.add_table(2, 2).cell(0, 0).text = "Importe"
    d.add_page_break()
    d.add_paragraph("Segunda hoja")
    d.save(folder / "Carta.docx")

    long_doc = docx.Document()
    for i in range(110):
        long_doc.add_paragraph(f"Párrafo {i}")
    long_doc.save(folder / "Largo.docx")

    p = pptx.Presentation()
    slide = p.slides.add_slide(p.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = pptx.dml.color.RGBColor(15, 45, 80)
    title = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(8), Inches(1))
    title.text = "Presentación"
    run = title.text_frame.paragraphs[0].runs[0]
    run.font.size = Pt(32)
    run.font.bold = True
    run.font.color.rgb = pptx.dml.color.RGBColor(255, 255, 255)
    slide.shapes.add_picture(str(img), Inches(1), Inches(2), Inches(3))
    slide.shapes.add_table(2, 2, Inches(1), Inches(4), Inches(6), Inches(2)).table.cell(0, 0).text = "Métrica"
    slide.notes_slide.notes_text_frame.text = "Notas privadas"
    p.slides.add_slide(p.slide_layouts[0]).shapes.title.text = "Cierre"
    p.save(folder / "Demo.pptx")

    book = openpyxl.Workbook()
    a = book.active
    a.merge_cells("A1:C1")
    a["A1"] = "Balance"
    a["A1"].alignment = Alignment(horizontal="center")
    a["A1"].fill = PatternFill("solid", fgColor="FFAABB")
    a.column_dimensions["A"].width = 22
    a["C2"] = 12.5
    a["C2"].number_format = "0.00"
    book.create_sheet("Ventas")["A1"] = "Pedidos"
    book.save(folder / "Libro.xlsx")
    subprocess.run(["node","--input-type=module","-e",
        """import * as x from 'xlsx';
        const wb=x.utils.book_new()
        x.utils.book_append_sheet(wb,x.utils.aoa_to_sheet([['Muestra XLS', 123]]),'Hoja')
        process.stdout.write(x.write(wb,{bookType:'biff8',type:'buffer'}))"""],
        check=True,stdout=(folder / "Anterior.xls").open("wb"))
    with zipfile.ZipFile(folder / "Libro.epub", "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>')
        z.writestr("book.opf", '<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>')
        z.writestr("style.css", 'h1{color:#125c81}body{font-size:20px}')
        z.writestr("a.xhtml", '<html xmlns="http://www.w3.org/1999/xhtml"><head><link rel="stylesheet" href="style.css"/></head><body><h1>Capítulo</h1><script>alert(1)</script><img src="https://example.org/bad.png"/>' + '<p>Texto de prueba.</p>'*70+'</body></html>')
    pdf = Canvas(str(folder / "Prueba.pdf"))
    for i in range(200):
        pdf.drawString(90, 600, f"Folio PDF {i}")
        pdf.showPage()
    pdf.save()
    for name, data in {
        "datos.csv": "clave,valor\na,001",
        "datos.tsv": "clave\tvalor\na\t001",
        "guía.markdown": "# Saludo\n\n$x^2$\n\n```js\nconst a = 2\n```\n\n```mermaid\ngraph TD\nA-->B\n```",
        "fuente.py": "def prueba():\n    return 42\n"*500,
        ".env": "TEST=prueba",
    }.items():
        (folder / name).write_text(data)


def run(page, folder, name):
    page.goto(os.getenv("FOLIO_URL", "http://127.0.0.1:4173"))
    page.locator('input[type=file]').set_input_files(folder / name)
    page.locator(".reader").wait_for()
    page.locator(".rendering").wait_for(state="hidden")
    click = lambda label: page.get_by_role("button", name=label, exact=True).first.click()
    frame = page.frame_locator("iframe")
    if name == "Largo.docx":
        click("Continuo")
        page.locator(".rendering").wait_for(state="hidden")
        assert frame.locator("section.docx").count() > 1
        assert frame.locator("p").count() == 110
    elif name.endswith("docx"):
        frame.get_by_text("Cabecera").wait_for()
        assert frame.locator("td").count() == 4
        click("Buscar en el documento")
        page.get_by_placeholder("Buscar en el texto").fill("Importe")
        click("Ir")
        page.locator(".drawer .action").first.click()
        page.locator(".rendering").wait_for(state="hidden")
        assert frame.locator("body").evaluate("el=>el.ownerDocument.defaultView.CSS.highlights.has('match')")
        assert frame.get_by_text("Párrafo rojo").evaluate("el=>getComputedStyle(el).color") == "rgb(255, 0, 0)"
        assert frame.locator("img").first.evaluate("el=>el.naturalWidth") == 160
        click("Siguiente")
        frame.get_by_text("Segunda hoja").wait_for()
        click("Marcar posición actual")
        click("Fijar")
        click("Volver")
        click("Retomar lectura")
        frame.get_by_text("Segunda hoja").wait_for()
        assert page.locator('button[aria-label="Fijar"]').evaluate("e=>e.classList.contains('active')")
    elif name.endswith("pptx"):
        slide = page.locator(".slide-image")
        assert slide.locator("image").count() == 1
        assert slide.locator("td").count() == 4
        assert slide.locator("svg").first.get_attribute("viewBox") == "0 0 960 720"
        assert slide.get_by_text("Presentación").evaluate("e=>getComputedStyle(e).fontWeight") == "700"
        click("Miniaturas")
        page.locator(".miniature svg").first.wait_for()
        click("Miniaturas")
        click("Notas")
        page.get_by_text("Notas privadas").wait_for()
        click("Cerrar")
        click("Siguiente")
        slide.get_by_text("Cierre").wait_for()
    elif name.endswith("xlsx"):
        cell=page.get_by_text("Balance",exact=True)
        assert cell.bounding_box()["width"]>300
        assert cell.evaluate("el=>getComputedStyle(el).textAlign")=="center"
        page.get_by_text("12.50").wait_for()
        click("Ventas")
        page.get_by_text("Pedidos").wait_for()
    elif name.endswith("xls"):
        page.get_by_text("Muestra XLS",exact=True).wait_for()
    elif name.endswith(("tsv","csv")):
        page.get_by_text("001",exact=True).wait_for()
        click("Código fuente")
        page.locator(".cm-line").first.wait_for()
    elif name.endswith("epub"):
        assert frame.locator("h1").evaluate("el=>getComputedStyle(el).color") == "rgb(18, 92, 129)"
        assert frame.locator("script").count()==0
        click("Continuo")
        page.locator(".rendering").wait_for(state="hidden")
        click("Siguiente")
        assert frame.locator('html').evaluate("e=>e.scrollLeft")>0
    elif name.endswith("pdf"):
        page.locator(".textLayer").get_by_text("Folio PDF 0").wait_for()
        click("Continuo")
        page.locator(".paper-slot").first.wait_for()
        click("Recortar márgenes")
        page.locator(".rendering").wait_for(state="hidden")
        assert page.locator(".paper-slot").count()==200
        assert 0 < page.locator(".paper-slot canvas").count() < 12
        click("Miniaturas")
        page.locator(".miniature canvas").first.wait_for()
        assert page.locator(".miniature").count()<20
        click("Miniaturas")
    elif name.endswith("markdown"):
        page.locator(".katex").wait_for()
        page.locator('img[alt="Diagrama Mermaid"]').wait_for()
        click("Código fuente")
        page.locator(".cm-line").first.wait_for()
        click("Vista previa")
        page.locator(".katex").wait_for()
    else:
        page.locator(".cm-line").first.wait_for()
        if name==".env":
            assert "PRIVADO" in page.locator(".reader-title").inner_text()
            click("Volver")
            assert ".env" not in page.locator(".library").inner_text()
            return
        click("Buscar en el documento")
        page.get_by_placeholder("Buscar en el texto").fill("return")
        click("Ir")
        page.locator(".drawer .action").first.click()
        click("Ir a línea")
        page.locator('input[type=number]').fill("851")
        click("Ir")
        page.locator(".cm-lineNumbers").get_by_text("851",exact=True).wait_for()
    click("Volver")
    page.locator(".library").wait_for()


if __name__ == "__main__":
    with TemporaryDirectory() as folder, sync_playwright() as playwright:
        folder=Path(folder)
        documents(folder)
        browser=playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        failed=[]
        for f in sorted(folder.iterdir()):
            if f.suffix==".png":
                continue
            page=browser.new_page(viewport={"width":390,"height":844})
            page.set_default_timeout(15000)
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.on('console',lambda m: print(m.text[:240]) if m.type=='error' else None)
            def offline(route):
                if route.request.url.startswith("http://127.0.0.1:"):
                    route.continue_()
                else:
                    errors.append(route.request.url[:100])
                    route.abort()
            page.route("**/*",offline)
            try:
                run(page,folder,f.name)
                assert not errors, errors
                print("OK", f.name,flush=True)
            except Exception as e:
                print("FAIL",f.name,repr(e),errors,page.locator("body").inner_text()[:280],flush=True)
                failed.append(f.name)
            finally:
                page.close()
        assert not failed,failed
