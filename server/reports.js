const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} = require('docx');
const PDFDocument = require('pdfkit');

const LOGO_PATH = path.join(__dirname, '..', 'client', 'public', 'logo.png');

function formatDateTimeID(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function statusText(status) {
  const map = {
    DICETAK: 'Dicetak',
    MENUNGGU: 'Menunggu',
    DISIAPKAN: 'Disiapkan',
    SIAP_DIAMBIL: 'Siap Diambil',
    SELESAI: 'Selesai',
    DIBATALKAN: 'Dibatalkan',
    DIPINJAM: 'Dipinjam',
    MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
    DIKEMBALIKAN: 'Dikembalikan',
    RUSAK: 'Rusak',
    HILANG: 'Hilang'
  };
  return map[status] || status || '-';
}

// =========================================================
// 1. EXCEL (.xlsx) REPORT GENERATOR
// =========================================================
async function buildExcelBuffer(report, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.generatedBy || 'Admin Workshop PLTGU Cilegon';
  wb.created = new Date();

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B63CE' } };
  const accentFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF3FC' } };
  const zebraFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F8FC' } };
  const thinBorder = {
    top: { style: 'thin', color: { argb: 'FFD9DCE6' } },
    left: { style: 'thin', color: { argb: 'FFD9DCE6' } },
    bottom: { style: 'thin', color: { argb: 'FFD9DCE6' } },
    right: { style: 'thin', color: { argb: 'FFD9DCE6' } }
  };

  function styleHeaderRow(row) {
    row.height = 24;
    row.eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder;
    });
  }

  // --- SHEET 1: RINGKASAN ---
  const sh1 = wb.addWorksheet('Ringkasan', { views: [{ showGridLines: true }] });
  sh1.columns = [
    { width: 6 },
    { width: 32 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 18 }
  ];

  sh1.mergeCells('A1:F1');
  sh1.getCell('A1').value = 'LAPORAN OPERASIONAL WORKSHOP SHOPPING LIST - PLTGU CILEGON';
  sh1.getCell('A1').font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF222026' } };
  sh1.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };
  sh1.getRow(1).height = 28;

  sh1.mergeCells('A2:F2');
  sh1.getCell('A2').value = `Periode: ${meta.periodLabel}  |  Filter Bidang: ${meta.departmentLabel}  |  Dicetak: ${formatDateTimeID(meta.generatedAt)} oleh ${meta.generatedBy}`;
  sh1.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF555555' } };

  // KPI Section
  sh1.getCell('A4').value = 'I. RINGKASAN EKSEKUTIF';
  sh1.getCell('A4').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0B63CE' } };

  const s = report.summary;
  const kpiRows = [
    ['Total Transaksi', s.total_transactions, 'Kirim Request', s.request_count, 'Ambil Sendiri', s.self_pickup_count],
    ['Transaksi Selesai / Dicetak', s.completed_count, 'Transaksi Dibatalkan', s.cancelled_count, 'Total Unit Keluar', s.total_qty],
    ['Total Unit Tools', s.tools_qty, 'Total Unit Material', s.material_qty, 'Tools Dipinjam Aktif', s.loans_active],
    ['Tools Dikembalikan', s.loans_returned, 'Tools Overdue', s.loans_overdue, 'Tools Rusak / Hilang', s.loans_damaged_or_lost]
  ];

  kpiRows.forEach((vals, idx) => {
    const r = sh1.getRow(5 + idx);
    r.height = 22;
    vals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.border = thinBorder;
      if (cIdx % 2 === 0) {
        cell.fill = accentFill;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF222026' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0B63CE' } };
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  });

  // Department Summary
  let curRow = 11;
  sh1.getCell(`A${curRow}`).value = 'II. REKAPITULASI PER BIDANG / TIM';
  sh1.getCell(`A${curRow}`).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0B63CE' } };
  curRow++;

  const deptHdr = sh1.getRow(curRow);
  deptHdr.values = ['No', 'Bidang / Tim', 'Jumlah Transaksi', 'Unit Tools', 'Unit Material', 'Total Unit'];
  styleHeaderRow(deptHdr);
  curRow++;

  if (report.by_department.length === 0) {
    sh1.mergeCells(`A${curRow}:F${curRow}`);
    sh1.getCell(`A${curRow}`).value = 'Tidak ada transaksi pada periode ini.';
    sh1.getCell(`A${curRow}`).alignment = { horizontal: 'center' };
    curRow++;
  } else {
    report.by_department.forEach((d, idx) => {
      const r = sh1.getRow(curRow);
      r.values = [idx + 1, d.department, d.transactions, d.tools_qty, d.material_qty, d.total_qty];
      r.height = 20;
      r.eachCell((cell, col) => {
        cell.border = thinBorder;
        if (idx % 2 === 1) cell.fill = zebraFill;
        cell.alignment = { vertical: 'middle', horizontal: col === 2 ? 'left' : col === 1 ? 'center' : 'right' };
      });
      curRow++;
    });
  }

  // Top 10 Items
  curRow += 2;
  sh1.getCell(`A${curRow}`).value = 'III. TOP 10 TOOLS & MATERIAL PALING SERING DIGUNAKAN';
  sh1.getCell(`A${curRow}`).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0B63CE' } };
  curRow++;

  const topHdr = sh1.getRow(curRow);
  topHdr.values = ['No', 'Nama Barang', 'Kode & Jenis', 'Lokasi Rak', 'Frekuensi', 'Total Qty'];
  styleHeaderRow(topHdr);
  curRow++;

  if (report.top_items.length === 0) {
    sh1.mergeCells(`A${curRow}:F${curRow}`);
    sh1.getCell(`A${curRow}`).value = 'Belum ada pemakaian barang pada periode ini.';
    sh1.getCell(`A${curRow}`).alignment = { horizontal: 'center' };
  } else {
    report.top_items.forEach((it, idx) => {
      const r = sh1.getRow(curRow);
      r.values = [
        idx + 1,
        it.item_name,
        `${it.item_code} (${it.item_type})`,
        it.rack_location,
        `${it.frequency}x`,
        `${it.total_qty} ${it.unit}`
      ];
      r.height = 20;
      r.eachCell((cell, col) => {
        cell.border = thinBorder;
        if (idx % 2 === 1) cell.fill = zebraFill;
        cell.alignment = { vertical: 'middle', horizontal: col <= 3 ? (col === 1 ? 'center' : 'left') : 'right' };
      });
      curRow++;
    });
  }

  // --- SHEET 2: RINCIAN TRANSAKSI ---
  const sh2 = wb.addWorksheet('Rincian Transaksi', {
    views: [{ state: 'frozen', ySplit: 3 }]
  });
  sh2.columns = [
    { width: 6 },
    { width: 18 },
    { width: 18 },
    { width: 22 },
    { width: 24 },
    { width: 15 },
    { width: 14 },
    { width: 14 },
    { width: 46 },
    { width: 24 }
  ];

  sh2.mergeCells('A1:J1');
  sh2.getCell('A1').value = `RINCIAN TRANSAKSI WORKSHOP (${meta.periodLabel})`;
  sh2.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF222026' } };
  sh2.getRow(1).height = 24;

  const txHdr = sh2.getRow(3);
  txHdr.values = [
    'No',
    'Kode Slip',
    'Tanggal / Jam',
    'Nama Pemohon',
    'Bidang / Tim',
    'No. WO',
    'Mode',
    'Status',
    'Daftar Barang',
    'Catatan'
  ];
  styleHeaderRow(txHdr);
  sh2.autoFilter = 'A3:J3';

  report.transactions.forEach((tx, idx) => {
    const itemsText = tx.items
      .map((it) => `${it.item_code} ${it.item_name} (${it.qty} ${it.unit} - ${it.rack_location})`)
      .join('; ');
    const r = sh2.getRow(4 + idx);
    r.values = [
      idx + 1,
      tx.request_code,
      formatDateTimeID(tx.created_at),
      tx.requester_name,
      tx.department,
      tx.work_order || '-',
      tx.mode === 'SELF_PICKUP' ? 'Ambil Sendiri' : 'Kirim Request',
      statusText(tx.status),
      itemsText,
      tx.notes || '-'
    ];
    r.eachCell((cell, col) => {
      cell.border = thinBorder;
      if (idx % 2 === 1) cell.fill = zebraFill;
      cell.alignment = { vertical: 'top', horizontal: col === 1 ? 'center' : 'left', wrapText: true };
    });
  });

  // --- SHEET 3: PEMINJAMAN TOOLS ---
  const sh3 = wb.addWorksheet('Peminjaman Tools', {
    views: [{ state: 'frozen', ySplit: 3 }]
  });
  sh3.columns = [
    { width: 6 },
    { width: 18 },
    { width: 12 },
    { width: 28 },
    { width: 13 },
    { width: 20 },
    { width: 22 },
    { width: 12 },
    { width: 12 },
    { width: 18 },
    { width: 18 },
    { width: 24 }
  ];

  sh3.mergeCells('A1:L1');
  sh3.getCell('A1').value = `REKAP PEMINJAMAN & PENGEMBALIAN TOOLS (${meta.periodLabel})`;
  sh3.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF222026' } };
  sh3.getRow(1).height = 24;

  const loanHdr = sh3.getRow(3);
  loanHdr.values = [
    'No',
    'Kode Slip',
    'Kode Tool',
    'Nama Tools',
    'Lokasi Rak',
    'Peminjam',
    'Bidang / Tim',
    'Qty Pinjam',
    'Qty Kembali',
    'Target Kembali',
    'Status',
    'Catatan Pengembalian'
  ];
  styleHeaderRow(loanHdr);
  sh3.autoFilter = 'A3:L3';

  report.loans.forEach((loan, idx) => {
    const r = sh3.getRow(4 + idx);
    const st = loan.is_overdue ? `${statusText(loan.return_status)} (OVERDUE)` : statusText(loan.return_status);
    r.values = [
      idx + 1,
      loan.request_code,
      loan.item_code,
      loan.item_name,
      loan.rack_location,
      loan.requester_name,
      loan.department,
      `${loan.qty} ${loan.unit}`,
      `${loan.returned_qty || 0} ${loan.unit}`,
      formatDateTimeID(loan.return_due_at),
      st,
      loan.return_notes || '-'
    ];
    r.eachCell((cell, col) => {
      cell.border = thinBorder;
      if (idx % 2 === 1) cell.fill = zebraFill;
      cell.alignment = {
        vertical: 'top',
        horizontal: col === 1 ? 'center' : col === 8 || col === 9 ? 'right' : 'left',
        wrapText: true
      };
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

// =========================================================
// 2. WORD (.docx) REPORT GENERATOR
// =========================================================
function docxCell(text, { bold = false, fill, color = '222026', align = AlignmentType.LEFT, widthPct } = {}) {
  return new TableCell({
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 80, bottom: 80, left: 110, right: 110 },
    children: [
      new Paragraph({
        alignment: align,
        children: [new TextRun({ text: String(text ?? '-'), bold, size: 19, color, font: 'Calibri' })]
      })
    ]
  });
}

function docxTable(headers, rows, widths) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'D5D8E2' };
  const tableRows = [
    new TableRow({
      tableHeader: true,
      children: headers.map((h, i) =>
        docxCell(h, { bold: true, fill: '0B63CE', color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: widths?.[i] })
      )
    }),
    ...rows.map((r, rIdx) =>
      new TableRow({
        children: r.map((val, cIdx) =>
          docxCell(val, {
            fill: rIdx % 2 === 1 ? 'F7F8FC' : undefined,
            widthPct: widths?.[cIdx]
          })
        )
      })
    )
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: border,
      bottom: border,
      left: border,
      right: border,
      insideHorizontal: border,
      insideVertical: border
    },
    rows: tableRows
  });
}

async function buildDocxBuffer(report, meta) {
  const s = report.summary;
  const children = [];

  // Header with logo if available
  const headerRuns = [];
  if (fs.existsSync(LOGO_PATH)) {
    const logoBytes = fs.readFileSync(LOGO_PATH);
    headerRuns.push(
      new ImageRun({
        data: logoBytes,
        transformation: { width: 44, height: 44 },
        type: 'png'
      })
    );
    headerRuns.push(new TextRun({ text: '   ' }));
  }
  headerRuns.push(
    new TextRun({
      text: 'PLTGU CILEGON - LAPORAN OPERASIONAL WORKSHOP',
      bold: true,
      size: 28,
      color: '222026',
      font: 'Calibri'
    })
  );

  children.push(
    new Paragraph({
      children: headerRuns,
      spacing: { after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '0B63CE' } }
    })
  );

  children.push(
    new Paragraph({
      spacing: { after: 220 },
      children: [
        new TextRun({ text: `Periode: ${meta.periodLabel}`, bold: true, size: 20, font: 'Calibri' }),
        new TextRun({ text: `   |   Bidang: ${meta.departmentLabel}`, size: 20, font: 'Calibri', color: '555555' }),
        new TextRun({
          text: `\nDicetak pada ${formatDateTimeID(meta.generatedAt)} oleh ${meta.generatedBy}`,
          size: 18,
          italics: true,
          font: 'Calibri',
          color: '666666'
        })
      ]
    })
  );

  // Section 1: KPI
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 120, after: 100 },
      children: [new TextRun({ text: '1. Ringkasan Eksekutif', bold: true, size: 24, color: '0B63CE', font: 'Calibri' })]
    })
  );

  children.push(
    docxTable(
      ['Indikator Kinerja', 'Nilai', 'Indikator Peminjaman Tools', 'Nilai'],
      [
        ['Total Transaksi', `${s.total_transactions}`, 'Total Peminjaman Tools', `${s.loans_total}`],
        ['Kirim Request / Ambil Sendiri', `${s.request_count} / ${s.self_pickup_count}`, 'Tools Sudah Dikembalikan', `${s.loans_returned}`],
        ['Selesai / Dibatalkan', `${s.completed_count} / ${s.cancelled_count}`, 'Tools Masih Dipinjam', `${s.loans_active}`],
        ['Total Unit Keluar (Tools / Material)', `${s.total_qty} (${s.tools_qty} / ${s.material_qty})`, 'Tools Overdue / Rusak-Hilang', `${s.loans_overdue} / ${s.loans_damaged_or_lost}`]
      ],
      [35, 15, 35, 15]
    )
  );

  // Section 2: By Department
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [new TextRun({ text: '2. Rekapitulasi per Bidang / Tim', bold: true, size: 24, color: '0B63CE', font: 'Calibri' })]
    })
  );

  if (report.by_department.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: 'Tidak ada transaksi pada periode ini.', italics: true, size: 20 })] }));
  } else {
    children.push(
      docxTable(
        ['No', 'Bidang / Tim', 'Transaksi', 'Unit Tools', 'Unit Material', 'Total Unit'],
        report.by_department.map((d, i) => [
          `${i + 1}`,
          d.department,
          `${d.transactions}`,
          `${d.tools_qty}`,
          `${d.material_qty}`,
          `${d.total_qty}`
        ]),
        [8, 36, 14, 14, 14, 14]
      )
    );
  }

  // Section 3: Top 10
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [new TextRun({ text: '3. Top 10 Tools & Material Paling Sering Digunakan', bold: true, size: 24, color: '0B63CE', font: 'Calibri' })]
    })
  );

  if (report.top_items.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: 'Belum ada pemakaian barang pada periode ini.', italics: true, size: 20 })] }));
  } else {
    children.push(
      docxTable(
        ['No', 'Kode', 'Nama Barang', 'Lokasi Rak', 'Frekuensi', 'Total Qty'],
        report.top_items.map((it, i) => [
          `${i + 1}`,
          it.item_code,
          it.item_name,
          it.rack_location,
          `${it.frequency}x`,
          `${it.total_qty} ${it.unit}`
        ]),
        [7, 13, 38, 16, 12, 14]
      )
    );
  }

  // Section 4: Transactions
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [new TextRun({ text: '4. Rincian Transaksi Periode', bold: true, size: 24, color: '0B63CE', font: 'Calibri' })]
    })
  );

  if (report.transactions.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: 'Tidak ada rincian transaksi.', italics: true, size: 20 })] }));
  } else {
    children.push(
      docxTable(
        ['Kode Slip', 'Waktu', 'Pemohon & Bidang', 'No. WO', 'Status', 'Daftar Barang'],
        report.transactions.slice(0, 100).map((tx) => [
          tx.request_code,
          formatDateTimeID(tx.created_at),
          `${tx.requester_name}\n(${tx.department})`,
          tx.work_order || '-',
          statusText(tx.status),
          tx.items.map((it) => `${it.item_name} (${it.qty} ${it.unit})`).join(', ')
        ]),
        [15, 14, 18, 11, 12, 30]
      )
    );
  }

  // Section 5: Tool Loans
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 100 },
      children: [new TextRun({ text: '5. Status Peminjaman & Pengembalian Tools', bold: true, size: 24, color: '0B63CE', font: 'Calibri' })]
    })
  );

  if (report.loans.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: 'Tidak ada data peminjaman tools pada periode ini.', italics: true, size: 20 })] }));
  } else {
    children.push(
      docxTable(
        ['Slip', 'Tools & Rak', 'Peminjam', 'Pinjam / Kembali', 'Status'],
        report.loans.slice(0, 100).map((l) => [
          l.request_code,
          `${l.item_name} (${l.rack_location})`,
          `${l.requester_name} (${l.department})`,
          `${l.qty} / ${l.returned_qty || 0} ${l.unit}`,
          l.is_overdue ? `${statusText(l.return_status)} (OVERDUE)` : statusText(l.return_status)
        ]),
        [16, 28, 22, 16, 18]
      )
    );
  }

  // Signatures
  children.push(
    new Paragraph({
      spacing: { before: 360, after: 80 },
      children: [new TextRun({ text: 'Pengesahan Laporan', bold: true, size: 22, color: '222026', font: 'Calibri' })]
    })
  );

  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Disiapkan oleh,', size: 20 })] }),
                new Paragraph({ spacing: { before: 700 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: meta.generatedBy || 'Admin Workshop', bold: true, size: 20 })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Admin / Penjaga Workshop', size: 18, color: '666666' })] })
              ]
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Mengetahui,', size: 20 })] }),
                new Paragraph({ spacing: { before: 700 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: '( ........................................ )', bold: true, size: 20 })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Supervisor Pemeliharaan PLTGU Cilegon', size: 18, color: '666666' })] })
              ]
            })
          ]
        })
      ]
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 }
          }
        },
        children
      }
    ]
  });

  return Packer.toBuffer(doc);
}

// =========================================================
// 3. PDF (.pdf) REPORT GENERATOR
// =========================================================
function buildPdfBuffer(report, meta) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `Laporan Workshop PLTGU Cilegon - ${meta.periodLabel}`,
        Author: meta.generatedBy || 'Admin Workshop PLTGU Cilegon'
      }
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 80; // 515pt
    const startX = 40;

    function ensureSpace(neededHeight) {
      if (doc.y + neededHeight > doc.page.height - 55) {
        doc.addPage();
      }
    }

    function drawSectionTitle(text) {
      ensureSpace(34);
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0B63CE').text(text, startX);
      doc.moveDown(0.3);
    }

    function drawSimpleTable(headers, rows, colWidths) {
      const rowPadding = 5;
      const drawHeader = () => {
        const y = doc.y;
        doc.save();
        doc.rect(startX, y, pageWidth, 20).fill('#0B63CE');
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
        let x = startX;
        headers.forEach((h, i) => {
          doc.text(h, x + 4, y + 6, { width: colWidths[i] - 8, ellipsis: true });
          x += colWidths[i];
        });
        doc.restore();
        doc.y = y + 20;
      };

      ensureSpace(45);
      drawHeader();

      if (rows.length === 0) {
        const y = doc.y;
        doc.rect(startX, y, pageWidth, 20).stroke('#D9DCE6');
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#666666').text('Tidak ada data pada periode ini.', startX + 6, y + 6);
        doc.y = y + 22;
        return;
      }

      rows.forEach((row, rIdx) => {
        doc.font('Helvetica').fontSize(8);
        const heights = row.map((cell, i) =>
          doc.heightOfString(String(cell ?? '-'), { width: colWidths[i] - 8 })
        );
        const rowH = Math.max(18, Math.max(...heights) + rowPadding * 2);

        if (doc.y + rowH > doc.page.height - 55) {
          doc.addPage();
          drawHeader();
        }

        const y = doc.y;
        if (rIdx % 2 === 1) {
          doc.save();
          doc.rect(startX, y, pageWidth, rowH).fill('#F7F8FC');
          doc.restore();
        }

        doc.strokeColor('#E2E5EE').lineWidth(0.5).rect(startX, y, pageWidth, rowH).stroke();
        doc.font('Helvetica').fontSize(8).fillColor('#222026');
        let x = startX;
        row.forEach((cell, i) => {
          doc.text(String(cell ?? '-'), x + 4, y + rowPadding, { width: colWidths[i] - 8 });
          x += colWidths[i];
        });
        doc.y = y + rowH;
      });
    }

    // Header Kop
    const headerTop = doc.y;
    if (fs.existsSync(LOGO_PATH)) {
      try {
        doc.image(LOGO_PATH, startX, headerTop, { width: 38, height: 38 });
      } catch {
        // Ignore image error
      }
    }

    const textStartX = fs.existsSync(LOGO_PATH) ? startX + 48 : startX;
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#222026').text('LAPORAN OPERASIONAL WORKSHOP', textStartX, headerTop);
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0B63CE').text('PLTGU CILEGON - WORKSHOP SHOPPING LIST', textStartX, headerTop + 17);
    doc.font('Helvetica').fontSize(8.5).fillColor('#555555').text(
      `Periode: ${meta.periodLabel}  |  Bidang: ${meta.departmentLabel}  |  Dicetak: ${formatDateTimeID(meta.generatedAt)} (${meta.generatedBy})`,
      textStartX,
      headerTop + 31
    );

    // Accent bar
    doc.rect(startX, headerTop + 47, pageWidth * 0.72, 2.5).fill('#0B63CE');
    doc.rect(startX + pageWidth * 0.72, headerTop + 47, pageWidth * 0.28, 2.5).fill('#F5B800');
    doc.y = headerTop + 58;

    // KPI Cards (4 boxes)
    const s = report.summary;
    const kpiBoxes = [
      { label: 'Total Transaksi', value: String(s.total_transactions), sub: `Req: ${s.request_count} | Ambil: ${s.self_pickup_count}` },
      { label: 'Total Unit Keluar', value: String(s.total_qty), sub: `Tools: ${s.tools_qty} | Mat: ${s.material_qty}` },
      { label: 'Tools Dipinjam Aktif', value: String(s.loans_active), sub: `Overdue: ${s.loans_overdue} | Rusak/Hlg: ${s.loans_damaged_or_lost}` },
      { label: 'Tools Dikembalikan', value: String(s.loans_returned), sub: `Total Pinjam: ${s.loans_total}` }
    ];

    const boxW = (pageWidth - 24) / 4;
    const boxY = doc.y;
    kpiBoxes.forEach((box, idx) => {
      const bx = startX + idx * (boxW + 8);
      doc.save();
      doc.roundedRect(bx, boxY, boxW, 54, 6).fillAndStroke(idx === 0 ? '#222026' : '#F5F6FA', '#D9DCE6');
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(idx === 0 ? '#D8D3F5' : '#555555').text(box.label, bx + 8, boxY + 8, { width: boxW - 16 });
      doc.font('Helvetica-Bold').fontSize(16).fillColor(idx === 0 ? '#FFFFFF' : '#0B63CE').text(box.value, bx + 8, boxY + 20, { width: boxW - 16 });
      doc.font('Helvetica').fontSize(7).fillColor(idx === 0 ? '#C7C5D3' : '#666666').text(box.sub, bx + 8, boxY + 40, { width: boxW - 16 });
      doc.restore();
    });
    doc.y = boxY + 66;

    // Section 1: By Department
    drawSectionTitle('1. Rekapitulasi per Bidang / Tim');
    drawSimpleTable(
      ['No', 'Bidang / Tim', 'Transaksi', 'Unit Tools', 'Unit Material', 'Total Unit'],
      report.by_department.map((d, i) => [i + 1, d.department, d.transactions, d.tools_qty, d.material_qty, d.total_qty]),
      [30, 215, 65, 65, 70, 70]
    );

    // Section 2: Top 10
    drawSectionTitle('2. Top 10 Tools & Material Paling Sering Digunakan');
    drawSimpleTable(
      ['No', 'Kode', 'Nama Barang', 'Rak', 'Frek.', 'Total Qty'],
      report.top_items.map((it, i) => [
        i + 1,
        it.item_code,
        it.item_name,
        it.rack_location,
        `${it.frequency}x`,
        `${it.total_qty} ${it.unit}`
      ]),
      [28, 58, 224, 75, 50, 80]
    );

    // Section 3: Transactions
    drawSectionTitle('3. Rincian Transaksi Periode');
    drawSimpleTable(
      ['Kode Slip', 'Waktu', 'Pemohon', 'Bidang', 'Status', 'Barang'],
      report.transactions.slice(0, 100).map((tx) => [
        tx.request_code,
        formatDateTimeID(tx.created_at),
        tx.requester_name,
        tx.department,
        statusText(tx.status),
        tx.items.map((it) => `${it.item_name} (${it.qty} ${it.unit})`).join(', ')
      ]),
      [78, 72, 75, 82, 58, 150]
    );

    // Section 4: Loans
    drawSectionTitle('4. Status Peminjaman & Pengembalian Tools');
    drawSimpleTable(
      ['Kode Slip', 'Tools & Rak', 'Peminjam', 'Pinjam/Kembali', 'Status'],
      report.loans.slice(0, 100).map((l) => [
        l.request_code,
        `${l.item_name} (${l.rack_location})`,
        `${l.requester_name} (${l.department})`,
        `${l.qty} / ${l.returned_qty || 0} ${l.unit}`,
        l.is_overdue ? `${statusText(l.return_status)} (OVERDUE)` : statusText(l.return_status)
      ]),
      [78, 150, 115, 77, 95]
    );

    // Signatures
    ensureSpace(95);
    doc.moveDown(1.2);
    const sigY = doc.y;
    doc.font('Helvetica').fontSize(9).fillColor('#222026');
    doc.text('Disiapkan oleh,', startX, sigY, { width: pageWidth / 2, align: 'center' });
    doc.text('Mengetahui,', startX + pageWidth / 2, sigY, { width: pageWidth / 2, align: 'center' });
    doc.font('Helvetica-Bold').text(meta.generatedBy || 'Admin Workshop', startX, sigY + 48, { width: pageWidth / 2, align: 'center' });
    doc.text('( ........................................ )', startX + pageWidth / 2, sigY + 48, { width: pageWidth / 2, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#666666');
    doc.text('Admin / Penjaga Workshop', startX, sigY + 62, { width: pageWidth / 2, align: 'center' });
    doc.text('Supervisor Pemeliharaan PLTGU Cilegon', startX + pageWidth / 2, sigY + 62, { width: pageWidth / 2, align: 'center' });

    // Page numbers footer
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font('Helvetica').fontSize(8).fillColor('#888888').text(
        `PLTGU Cilegon Workshop Shopping List  |  Halaman ${i + 1} dari ${range.count}`,
        startX,
        doc.page.height - 30,
        { width: pageWidth, align: 'right' }
      );
    }

    doc.end();
  });
}

module.exports = {
  buildExcelBuffer,
  buildDocxBuffer,
  buildPdfBuffer
};
