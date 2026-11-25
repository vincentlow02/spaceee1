"""Render the generated vector sheets without scaling their millimetre coordinates."""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas


def render(source):
    sheet = ET.parse(source).getroot()
    assert sheet.get("viewBox") == "0 0 210 297"
    pdf = Canvas(str(source.with_suffix(".pdf")), pagesize=A4, invariant=1)
    pdf.setTitle("Spaceee ArUco V1 " + source.stem)
    for shape in sheet:
        x = float(shape.get("x")) * mm
        y = A4[1] - float(shape.get("y")) * mm
        if shape.tag.endswith("}rect"):
            width = float(shape.get("width")) * mm
            height = float(shape.get("height")) * mm
            pdf.setFillColor(shape.get("fill"))
            pdf.rect(x, y - height, width, height, fill=1, stroke=0)
        elif shape.tag.endswith("}text"):
            pdf.setFillColor("black")
            font = "Helvetica-Bold" if shape.get("font-weight") == "bold" else "Helvetica"
            pdf.setFont(font, float(shape.get("font-size")) * mm)
            draw = pdf.drawCentredString if shape.get("text-anchor") == "middle" else pdf.drawString
            draw(x, y, shape.text)
        else:
            raise ValueError(f"Unsupported SVG element: {shape.tag}")
    pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    for svg in sys.argv[1:]:
        render(Path(svg))
