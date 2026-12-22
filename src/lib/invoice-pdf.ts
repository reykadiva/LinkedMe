import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import {
  formatCurrency,
  formatQty,
  formatWhmcsDate,
  getTodayDateInput,
  normalizeLineItem,
} from "./invoice-utils";
import type { InvoiceItem, InvoiceSettings, InvoiceStatus } from "./types";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 46;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

const C_INK = rgb(0.094, 0.094, 0.106); // #18181B
const C_MUTED = rgb(0.322, 0.322, 0.357); // #52525B
const C_SUBTLE = rgb(0.443, 0.443, 0.478); // #71717A
const C_BORDER = rgb(0.831, 0.831, 0.847); // #D4D4D8
const C_ROW_BORDER = rgb(0.894, 0.894, 0.906); // #E4E4E7
const C_HEADER_BG = rgb(0.957, 0.957, 0.961); // #F4F4F5
const C_AMBER = rgb(0.949, 0.675, 0.204); // #F2AC34
const C_WHITE = rgb(1, 1, 1);

function getRibbonColor(status: InvoiceStatus) {
  switch (status) {
    case "PAID":
      return rgb(0.133, 0.773, 0.369); // #22C55E
    case "PARTIAL":
      return rgb(0.851, 0.467, 0.024); // #D97706
    case "CANCELLED":
      return rgb(0.392, 0.455, 0.545); // #64748B
    case "UNPAID":
    default:
      return rgb(0.863, 0.149, 0.149); // #DC2626
  }
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          // Break very long tokens cleanly.
          let chunk = "";
          for (const ch of word) {
            const next = chunk + ch;
            if (font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRightText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color = C_INK
) {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: rightX - width, y, size, font, color });
}

function drawArchieEmblemVector(page: PDFPage, x: number, topY: number, size: number) {
  const scale = size / 100;

  // pdf-lib drawSvgPath uses top-down SVG coordinates anchored at (x, topY) when x, y, scale are provided.
  page.drawSvgPath(
    "M 14 86 L 44 14 L 56 14 L 68 42 L 58 49 L 50 30 L 27 86 Z",
    { x, y: topY, scale, color: C_INK }
  );
  page.drawSvgPath("M 65 63 L 75 54 L 86 86 L 73 86 Z", {
    x,
    y: topY,
    scale,
    color: C_INK,
  });
  page.drawSvgPath(
    "M 37 62 L 45 54 L 53 63 L 77 36 L 85 44 L 53 80 Z",
    { x, y: topY, scale, color: C_AMBER }
  );
}

export async function generateInvoicePdfBytes(
  invoice: InvoiceItem,
  settings: InvoiceSettings
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // White paper background
  page.drawRectangle({
    x: 0,
    y: 0,
    width: A4_WIDTH,
    height: A4_HEIGHT,
    color: C_WHITE,
  });

  const showRibbon = invoice.showStatusRibbon !== false;

  // Top-right diagonal status ribbon (top-down SVG coordinates anchored at top-left (0, A4_HEIGHT))
  if (showRibbon) {
    const ribbonColor = getRibbonColor(invoice.status);
    const outerOffset = 108;
    const innerOffset = 72;
    const ribbonSvgPath = [
      `M ${(A4_WIDTH - outerOffset).toFixed(2)} 0`,
      `L ${(A4_WIDTH - innerOffset).toFixed(2)} 0`,
      `L ${A4_WIDTH.toFixed(2)} ${innerOffset.toFixed(2)}`,
      `L ${A4_WIDTH.toFixed(2)} ${outerOffset.toFixed(2)}`,
      "Z",
    ].join(" ");
    page.drawSvgPath(ribbonSvgPath, { x: 0, y: A4_HEIGHT, color: ribbonColor });

    const statusText = invoice.status;
    const statusSize = statusText.length > 7 ? 8.2 : 9.5;
    const statusWidth = fontBold.widthOfTextAtSize(statusText, statusSize);
    const midDiag = (outerOffset + innerOffset) / 2;
    const centerX = A4_WIDTH - midDiag / 2;
    const centerY = A4_HEIGHT - midDiag / 2;
    const rad = -Math.PI / 4;
    page.drawText(statusText, {
      x: centerX - (statusWidth / 2) * Math.cos(rad) - 2.5,
      y: centerY - (statusWidth / 2) * Math.sin(rad) - 2.5,
      size: statusSize,
      font: fontBold,
      color: C_WHITE,
      rotate: degrees(-45),
    });
  }

  // Header Left: Logo + Wordmark + Subtitle
  const headerTopY = A4_HEIGHT - 48;
  let embeddedCustomLogo = false;
  if (settings.logoDataUrl.startsWith("data:image/png;base64,")) {
    try {
      const base64 = settings.logoDataUrl.split(",")[1] ?? "";
      const img = await doc.embedPng(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      page.drawImage(img, {
        x: MARGIN_X,
        y: headerTopY - 38,
        width: 38,
        height: 38,
      });
      embeddedCustomLogo = true;
    } catch {
      embeddedCustomLogo = false;
    }
  } else if (
    settings.logoDataUrl.startsWith("data:image/jpeg;base64,") ||
    settings.logoDataUrl.startsWith("data:image/jpg;base64,")
  ) {
    try {
      const base64 = settings.logoDataUrl.split(",")[1] ?? "";
      const img = await doc.embedJpg(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      page.drawImage(img, {
        x: MARGIN_X,
        y: headerTopY - 38,
        width: 38,
        height: 38,
      });
      embeddedCustomLogo = true;
    } catch {
      embeddedCustomLogo = false;
    }
  }

  if (!embeddedCustomLogo) {
    drawArchieEmblemVector(page, MARGIN_X, headerTopY, 44);
  }

  const brandX = MARGIN_X + 52;
  const issuerLines = settings.issuerName.trim().toUpperCase().split(/\s+/);
  const firstWord = issuerLines[0] || "ARCHIE";
  const restWords = issuerLines.slice(1).join(" ");

  page.drawText(firstWord, {
    x: brandX,
    y: headerTopY - 11,
    size: 13,
    font: fontBold,
    color: C_INK,
  });

  const firstW = fontBold.widthOfTextAtSize(firstWord, 13);
  page.drawText("/", {
    x: brandX + firstW + 4,
    y: headerTopY - 11,
    size: 13,
    font: fontBold,
    color: C_AMBER,
  });

  if (restWords) {
    page.drawText(restWords, {
      x: brandX,
      y: headerTopY - 25,
      size: 13,
      font: fontBold,
      color: C_INK,
    });
  }

  if (settings.issuerSubtitle) {
    page.drawText(settings.issuerSubtitle, {
      x: brandX,
      y: headerTopY - (restWords ? 38 : 25),
      size: 8.5,
      font: fontRegular,
      color: C_SUBTLE,
    });
  }

  // Header Right: INVOICE #number + dates (shifted slightly left of ribbon when shown)
  const rightColX = A4_WIDTH - MARGIN_X - (showRibbon ? 24 : 0);
  drawRightText(
    page,
    `INVOICE #${invoice.number}`,
    rightColX,
    headerTopY - 14,
    fontBold,
    17,
    C_INK
  );
  drawRightText(
    page,
    `Invoice Date: ${formatWhmcsDate(invoice.invoiceDate)}`,
    rightColX,
    headerTopY - 30,
    fontRegular,
    8.5,
    C_MUTED
  );
  drawRightText(
    page,
    `Due Date: ${formatWhmcsDate(invoice.dueDate)}`,
    rightColX,
    headerTopY - 42,
    fontRegular,
    8.5,
    C_MUTED
  );

  // Divider
  let cursorY = headerTopY - 62;
  page.drawLine({
    start: { x: MARGIN_X, y: cursorY },
    end: { x: A4_WIDTH - MARGIN_X, y: cursorY },
    thickness: 0.75,
    color: C_BORDER,
  });

  // Invoiced To (left) & Bank Account (right) two-column block
  const blockTopY = cursorY - 22;
  let leftCursorY = blockTopY;
  const resolvedBankAccount =
    invoice.showBankAccount !== false
      ? invoice.bankAccountSnapshot ??
        settings.paymentAccounts?.find(
          (a) => a.id === invoice.paymentAccountId
        ) ??
        null
      : null;
  const hasBankAccount = Boolean(
    resolvedBankAccount &&
      (resolvedBankAccount.bankName ||
        resolvedBankAccount.accountName ||
        resolvedBankAccount.accountNumber)
  );

  page.drawText("Invoiced To:", {
    x: MARGIN_X,
    y: leftCursorY,
    size: 9.5,
    font: fontBold,
    color: C_MUTED,
  });
  leftCursorY -= 15;
  page.drawText(invoice.clientName || "-", {
    x: MARGIN_X,
    y: leftCursorY,
    size: 10.5,
    font: fontBold,
    color: C_INK,
  });

  if (invoice.clientAddress) {
    const addrLines = wrapText(
      invoice.clientAddress,
      fontRegular,
      9,
      hasBankAccount ? CONTENT_WIDTH * 0.54 : CONTENT_WIDTH * 0.65
    );
    for (const line of addrLines) {
      leftCursorY -= 13;
      if (line) {
        page.drawText(line, {
          x: MARGIN_X,
          y: leftCursorY,
          size: 9,
          font: fontRegular,
          color: C_MUTED,
        });
      }
    }
  }

  let rightCursorY = blockTopY;
  if (hasBankAccount && resolvedBankAccount) {
    const bankRightX = A4_WIDTH - MARGIN_X;
    drawRightText(
      page,
      "Bank Account:",
      bankRightX,
      rightCursorY,
      fontBold,
      9.5,
      C_MUTED
    );
    if (resolvedBankAccount.bankName) {
      rightCursorY -= 15;
      drawRightText(
        page,
        resolvedBankAccount.bankName,
        bankRightX,
        rightCursorY,
        fontBold,
        10.5,
        C_INK
      );
    }
    if (resolvedBankAccount.accountName) {
      rightCursorY -= 13;
      drawRightText(
        page,
        `a/n ${resolvedBankAccount.accountName}`,
        bankRightX,
        rightCursorY,
        fontRegular,
        9,
        C_MUTED
      );
    }
    if (resolvedBankAccount.accountNumber) {
      rightCursorY -= 13;
      drawRightText(
        page,
        resolvedBankAccount.accountNumber,
        bankRightX,
        rightCursorY,
        fontBold,
        9,
        C_INK
      );
    }
  }

  cursorY = Math.min(leftCursorY, rightCursorY);

  // Line Items Table (4 columns: Description | Qty | Unit Price | Total)
  cursorY -= 24;
  const itemsTableTopY = cursorY;
  const qtyColWidth = 46;
  const unitColWidth = 98;
  const totalColWidth = 102;
  const descColWidth =
    CONTENT_WIDTH - qtyColWidth - unitColWidth - totalColWidth;
  const rowPadX = 10;

  const qtyRightX = MARGIN_X + descColWidth + qtyColWidth - rowPadX;
  const unitRightX =
    MARGIN_X + descColWidth + qtyColWidth + unitColWidth - rowPadX;
  const totalRightX = A4_WIDTH - MARGIN_X - rowPadX;

  // Table header
  const tableHeaderH = 24;
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - tableHeaderH,
    width: CONTENT_WIDTH,
    height: tableHeaderH,
    color: C_HEADER_BG,
    borderColor: C_BORDER,
    borderWidth: 0.75,
  });
  page.drawText("Description", {
    x: MARGIN_X + rowPadX,
    y: cursorY - 15.5,
    size: 9,
    font: fontBold,
    color: C_INK,
  });
  drawRightText(page, "Qty", qtyRightX, cursorY - 15.5, fontBold, 9, C_INK);
  drawRightText(
    page,
    "Unit Price",
    unitRightX,
    cursorY - 15.5,
    fontBold,
    9,
    C_INK
  );
  drawRightText(page, "Total", totalRightX, cursorY - 15.5, fontBold, 9, C_INK);
  cursorY -= tableHeaderH;

  for (const rawItem of invoice.items) {
    const item = normalizeLineItem(rawItem);
    const titleLines = wrapText(
      item.description || "Untitled item",
      fontBold,
      9.2,
      descColWidth - rowPadX * 2
    );
    const detailLines = item.details
      ? wrapText(item.details, fontRegular, 8, descColWidth - rowPadX * 2)
      : [];

    const lineCount = titleLines.length + detailLines.length;
    const rowH = Math.max(
      28,
      14 + titleLines.length * 13 + detailLines.length * 11.5
    );

    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      borderColor: C_ROW_BORDER,
      borderWidth: 0.6,
    });

    let textY = cursorY - 15;
    for (const line of titleLines) {
      if (line) {
        page.drawText(line, {
          x: MARGIN_X + rowPadX,
          y: textY,
          size: 9.2,
          font: fontBold,
          color: C_INK,
        });
      }
      textY -= 13;
    }

    for (const line of detailLines) {
      if (line) {
        page.drawText(line, {
          x: MARGIN_X + rowPadX,
          y: textY,
          size: 8,
          font: fontRegular,
          color: C_MUTED,
        });
      }
      textY -= 11.5;
    }

    if (lineCount > 0) {
      drawRightText(
        page,
        formatQty(item.qty),
        qtyRightX,
        cursorY - 15,
        fontRegular,
        9,
        C_INK
      );
      drawRightText(
        page,
        formatCurrency(item.unitPrice, settings.currencyFormat),
        unitRightX,
        cursorY - 15,
        fontRegular,
        9,
        C_MUTED
      );
      drawRightText(
        page,
        formatCurrency(item.amount, settings.currencyFormat),
        totalRightX,
        cursorY - 15,
        fontRegular,
        9.2,
        C_INK
      );
    }

    cursorY -= rowH;
  }

  // Summary rows: Sub Total, Credit, Total
  const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
    {
      label: "Sub Total:",
      value: formatCurrency(invoice.subTotal, settings.currencyFormat),
    },
    {
      label: "Credit:",
      value: formatCurrency(invoice.credit, settings.currencyFormat),
    },
    {
      label: "Total:",
      value: formatCurrency(invoice.total, settings.currencyFormat),
      bold: true,
    },
  ];

  for (const row of summaryRows) {
    const rowH = 22;
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      color: row.bold ? C_HEADER_BG : C_WHITE,
      borderColor: C_ROW_BORDER,
      borderWidth: 0.6,
    });

    const f = row.bold ? fontBold : fontRegular;
    const sz = row.bold ? 9.5 : 9;
    drawRightText(
      page,
      row.label,
      A4_WIDTH - MARGIN_X - totalColWidth - rowPadX,
      cursorY - 14.5,
      row.bold ? fontBold : fontRegular,
      sz,
      row.bold ? C_INK : C_MUTED
    );
    drawRightText(
      page,
      row.value,
      A4_WIDTH - MARGIN_X - rowPadX,
      cursorY - 14.5,
      f,
      sz,
      C_INK
    );
    cursorY -= rowH;
  }

  // Outer border around Line Items table
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY,
    width: CONTENT_WIDTH,
    height: itemsTableTopY - cursorY,
    borderColor: C_BORDER,
    borderWidth: 0.85,
  });

  // Transactions Table
  cursorY -= 26;
  page.drawText("Transactions", {
    x: MARGIN_X,
    y: cursorY,
    size: 11,
    font: fontBold,
    color: C_INK,
  });
  cursorY -= 10;
  const txTableTopY = cursorY;

  const colWidths = [145, 125, 138, CONTENT_WIDTH - 145 - 125 - 138];
  const txHeaderH = 22;
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - txHeaderH,
    width: CONTENT_WIDTH,
    height: txHeaderH,
    color: C_HEADER_BG,
    borderColor: C_BORDER,
    borderWidth: 0.75,
  });

  const txHeaders = ["Transaction Date", "Gateway", "Transaction ID", "Amount"];
  let colX = MARGIN_X;
  txHeaders.forEach((h, i) => {
    if (i === 3) {
      drawRightText(
        page,
        h,
        A4_WIDTH - MARGIN_X - rowPadX,
        cursorY - 14.5,
        fontBold,
        8.5,
        C_INK
      );
    } else {
      page.drawText(h, {
        x: colX + rowPadX,
        y: cursorY - 14.5,
        size: 8.5,
        font: fontBold,
        color: C_INK,
      });
    }
    colX += colWidths[i];
  });
  cursorY -= txHeaderH;

  if (invoice.transactions.length === 0) {
    const emptyH = 26;
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - emptyH,
      width: CONTENT_WIDTH,
      height: emptyH,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    const emptyLabel = "No Related Transactions Found";
    const emptyW = fontRegular.widthOfTextAtSize(emptyLabel, 8.8);
    page.drawText(emptyLabel, {
      x: MARGIN_X + (CONTENT_WIDTH - emptyW) / 2,
      y: cursorY - 16,
      size: 8.8,
      font: fontRegular,
      color: C_MUTED,
    });
    cursorY -= emptyH;
  } else {
    for (const tx of invoice.transactions) {
      const destLines =
        tx.destination && tx.destination.trim()
          ? wrapText(
              tx.destination.trim(),
              fontRegular,
              7.2,
              colWidths[1] - rowPadX * 1.5
            ).slice(0, 2)
          : [];
      const txH = destLines.length > 0 ? 24 + destLines.length * 9.5 : 24;
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - txH,
        width: CONTENT_WIDTH,
        height: txH,
        borderColor: C_ROW_BORDER,
        borderWidth: 0.6,
      });
      const dateStr = formatWhmcsDate(tx.date);
      page.drawText(dateStr.slice(0, 32), {
        x: MARGIN_X + rowPadX,
        y: cursorY - 14.5,
        size: 8.2,
        font: fontRegular,
        color: C_INK,
      });
      page.drawText(tx.gateway.slice(0, 24), {
        x: MARGIN_X + colWidths[0] + rowPadX,
        y: cursorY - 14.5,
        size: 8.2,
        font: fontRegular,
        color: C_INK,
      });
      let destY = cursorY - 24.5;
      for (const line of destLines) {
        if (line) {
          page.drawText(line, {
            x: MARGIN_X + colWidths[0] + rowPadX,
            y: destY,
            size: 7.2,
            font: fontRegular,
            color: C_SUBTLE,
          });
        }
        destY -= 9.5;
      }
      page.drawText((tx.transactionId || "-").slice(0, 26), {
        x: MARGIN_X + colWidths[0] + colWidths[1] + rowPadX,
        y: cursorY - 14.5,
        size: 8.2,
        font: fontRegular,
        color: C_INK,
      });
      drawRightText(
        page,
        formatCurrency(tx.amount, settings.currencyFormat),
        A4_WIDTH - MARGIN_X - rowPadX,
        cursorY - 14.5,
        fontRegular,
        8.2,
        C_INK
      );
      cursorY -= txH;
    }
  }

  // Outer border around Transactions table
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY,
    width: CONTENT_WIDTH,
    height: txTableTopY - cursorY,
    borderColor: C_BORDER,
    borderWidth: 0.85,
  });

  // Footer
  const genText = `PDF Generated on ${formatWhmcsDate(getTodayDateInput())}`;
  const genW = fontRegular.widthOfTextAtSize(genText, 8.5);
  page.drawText(genText, {
    x: (A4_WIDTH - genW) / 2,
    y: 60,
    size: 8.5,
    font: fontRegular,
    color: C_SUBTLE,
  });

  if (settings.issuerSubtitle) {
    const subW = fontRegular.widthOfTextAtSize(settings.issuerSubtitle, 8.5);
    page.drawText(settings.issuerSubtitle, {
      x: (A4_WIDTH - subW) / 2,
      y: 46,
      size: 8.5,
      font: fontRegular,
      color: C_SUBTLE,
    });
  }

  return doc.save();
}

export async function downloadInvoicePdf(
  invoice: InvoiceItem,
  settings: InvoiceSettings
): Promise<void> {
  const bytes = await generateInvoicePdfBytes(invoice, settings);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/pdf",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `Invoice-${invoice.number}-${invoice.status}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
