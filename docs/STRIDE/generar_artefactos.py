"""Genera la tabla STRIDE compacta (.tex, .docx, .pdf) desde 02_tabla_stride.md.

Requisitos: python-docx, reportlab. Verificar PDF: pypdf.
Uso: python docs/STRIDE/generar_artefactos.py
"""

from __future__ import annotations

import re
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "02_tabla_stride.md"

CATEGORIES = {
    "S": "Spoofing",
    "T": "Tampering",
    "R": "Repudiation",
    "I": "Information Disclosure",
    "D": "Denial of Service",
    "E": "Elevation of Privilege",
}

FIELDS = (
    "id",
    "origin",
    "component",
    "threat",
    "cwe",
    "cause",
    "risk",
    "control",
    "evidence",
    "status",
)

HEADERS = ("Categoría", "Amenaza", "CWE", "Causa raíz", "Control preventivo", "Componente")

TEX_ESCAPES = {
    "\\": r"\textbackslash{}",
    "&": r"\&",
    "%": r"\%",
    "$": r"\$",
    "#": r"\#",
    "_": r"\_",
    "{": r"\{",
    "}": r"\}",
    "~": r"\textasciitilde{}",
    "^": r"\textasciicircum{}",
}


def parse_rows() -> list[dict[str, str]]:
    text = SOURCE.read_text(encoding="utf-8")
    section = re.search(r"(?s)## 1\..*?(?=\n## )", text)
    if section is None:
        raise ValueError("No se encontró la sección 1 en el documento canónico")
    rows = []
    for line in section.group(0).splitlines():
        if not re.match(r"^\| [STRIDE]-\d{2} \|", line):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) != len(FIELDS):
            raise ValueError(f"Fila con {len(cells)} celdas, esperadas {len(FIELDS)}: {line[:80]}")
        row = dict(zip(FIELDS, cells))
        row["category"] = CATEGORIES[row["id"][0]]
        rows.append(row)
    if len(rows) != 44:
        raise ValueError(f"Se esperaban 44 amenazas, se encontraron {len(rows)}")
    return rows


def short_threat(row: dict[str, str]) -> str:
    title = row["threat"].split(":", 1)[0].strip()
    return f"[{row['origin']}] {row['id']} {title}"


def clean(value: str) -> str:
    return value.replace("`", "")


def tex_escape(value: str) -> str:
    return "".join(TEX_ESCAPES.get(char, char) for char in clean(value))


def table_data(rows: list[dict[str, str]]) -> list[tuple[str, ...]]:
    data = [HEADERS]
    for row in rows:
        data.append(
            (
                row["category"],
                short_threat(row),
                row["cwe"],
                row["cause"],
                row["control"],
                row["component"],
            )
        )
    return data


def write_tex(rows: list[dict[str, str]]) -> Path:
    header = (
        "% Tabla 6: Modelado de amenazas STRIDE de SecureShop (versión ajustada)\n"
        "% Generada desde 02_tabla_stride.md con generar_artefactos.py.\n"
        "% Fase 1 (36 amenazas) en 01_analisis_stride.md.\n"
        "% Requiere en el preámbulo: \\usepackage{longtable} y \\usepackage{array}\n"
        "\\section{Modelado de amenazas STRIDE}\n"
        "\n"
        "\\setcounter{table}{5} % para que la tabla aparezca como Tabla 6\n"
        "{\\small\n"
        "\\setlength{\\tabcolsep}{4pt}\n"
        "\\renewcommand{\\arraystretch}{1.2}\n"
        "\\begin{longtable}{|>{\\raggedright\\arraybackslash}p{1.9cm}|"
        ">{\\raggedright\\arraybackslash}p{3.1cm}|"
        ">{\\raggedright\\arraybackslash}p{1.6cm}|"
        ">{\\raggedright\\arraybackslash}p{2.6cm}|"
        ">{\\raggedright\\arraybackslash}p{4.1cm}|"
        ">{\\raggedright\\arraybackslash}p{2.0cm}|}\n"
        "\\caption{Amenazas STRIDE de SecureShop: CWE, causa raíz, control y componente}\\label{tab:stride}\\\\\n\\hline\n"
    )
    head_cells = " & ".join(f"\\textbf{{{tex_escape(h)}}}" for h in HEADERS)
    body = []
    for index, row in enumerate(table_data(rows)):
        cells = " & ".join(tex_escape(cell) for cell in row)
        body.append(cells + (" \\\\ \\hline" if index == 0 else " \\\\ \\cline{1-6}"))
    footer = "\\end{longtable}\n}\n"
    output = ROOT / "03_tabla_stride.tex"
    output.write_text(header + head_cells + " \\\\\n \\hline\n\\endfirsthead\n\\hline\n" + head_cells + " \\\\\n \\hline\n\\endhead\n" + "\n".join(body[1:]) + "\n" + footer, encoding="utf-8")
    return output


def write_docx(rows: list[dict[str, str]]) -> Path:
    document = Document()
    section = document.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = section.page_height, section.page_width
    section.left_margin = section.right_margin = Cm(1.5)

    document.add_heading("Tabla 6: Modelado de amenazas STRIDE de SecureShop", level=1)
    document.add_paragraph(
        "Generada desde 02_tabla_stride.md. La fase 1 (36 amenazas) está en "
        "01_analisis_stride.md; el puente a estas 44 filas está en 02_tabla_stride.md."
    )

    data = table_data(rows)
    table = document.add_table(rows=1, cols=len(HEADERS))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    widths = [Cm(2.0), Cm(6.5), Cm(3.2), Cm(5.0), Cm(9.0), Cm(4.0)]

    header_row = table.rows[0]
    header_props = header_row._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    header_props.append(repeat)
    for index, text in enumerate(HEADERS):
        cell = header_row.cells[index]
        cell.text = text
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.bold = True
                run.font.size = Pt(8)

    for row in data[1:]:
        cells = table.add_row().cells
        for index, text in enumerate(row):
            cells[index].text = clean(text)
            for paragraph in cells[index].paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(7)

    for column, width in zip(table.columns, widths):
        column.width = width
    for row in table.rows:
        for index, width in enumerate(widths):
            row.cells[index].width = width

    output = ROOT / "03_tabla_stride.docx"
    document.save(output)
    return output


def write_pdf(rows: list[dict[str, str]]) -> Path:
    output = ROOT / "03_tabla_stride.pdf"
    document = SimpleDocTemplate(
        str(output),
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
        title="Tabla 6 - Modelado de amenazas STRIDE de SecureShop",
        author="SecureShop",
    )
    style = ParagraphStyle(
        "cell",
        fontName="Helvetica",
        fontSize=6.2,
        leading=7.6,
        alignment=TA_LEFT,
        spaceAfter=0,
    )
    header_style = ParagraphStyle(
        "header",
        parent=style,
        fontName="Helvetica-Bold",
        fontSize=7,
        leading=8,
        textColor=colors.white,
    )

    header = [Paragraph(xml_escape(text), header_style) for text in HEADERS]
    body = [
        [Paragraph(xml_escape(clean(cell)), style) for cell in row]
        for row in table_data(rows)[1:]
    ]
    table = Table([header, *body], colWidths=[18 * mm, 44 * mm, 23 * mm, 35 * mm, 62 * mm, 28 * mm], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F3864")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F2F4F8")]),
                ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    title_style = ParagraphStyle(
        "title",
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=12,
        spaceAfter=4,
    )
    note_style = ParagraphStyle(
        "note",
        parent=style,
        fontSize=7,
        leading=9,
        spaceAfter=6,
    )
    story = [
        Paragraph("Tabla 6: Modelado de amenazas STRIDE de SecureShop", title_style),
        Paragraph(
            xml_escape(
                "Generada desde 02_tabla_stride.md. Fase 1 (36 amenazas) en 01_analisis_stride.md."
            ),
            note_style,
        ),
        table,
    ]
    document.build(story)
    return output


def main() -> None:
    rows = parse_rows()
    for output in (write_tex(rows), write_docx(rows), write_pdf(rows)):
        print(f"Generado: {output}")


if __name__ == "__main__":
    main()
