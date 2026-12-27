import assert from 'node:assert/strict';
import {extractDocument,parseAmount,plainHtml,classify} from '../supabase/functions/super-worker/extract.mjs';
assert.equal(parseAmount('1.234,56'),1234.56);assert.equal(parseAmount('1,234.56'),1234.56);assert.equal(parseAmount('75.50'),75.5);
const inv=extractDocument({subject:'Factuur INV-123',filename:'factuur.pdf',text:'Leverancier: Voorbeeld Bouw\nFactuurnummer: INV-123\nFactuurdatum: 27-12-2026\nVervaldatum: 10-01-2027\nTotaal exclusief btw: € 1.000,00\nBTW-bedrag: € 210,00\nTotaal inclusief btw: € 1.210,00',sender:'Test'});
assert.equal(inv.total,1210);assert.equal(inv.net,1000);assert.equal(inv.vat,210);assert.equal(inv.number,'INV-123');assert.equal(inv.docDate,'2026-12-27');assert.equal(inv.dueDate,'2027-01-10');
const q=extractDocument({filename:'Offerte 12.pdf',text:plainHtml('<p>Offertenummer: OFF-12</p><p>Totaalbedrag: &euro; 15.500,00</p><p>Geldig tot: 2027-02-01</p>')});assert.equal(q.type,'offer');assert.equal(q.total,15500);assert.equal(q.dueDate,'2027-02-01');assert.equal(classify('Offerteaanvraag','',''), 'request');assert.equal(extractDocument({filename:'factuur-scan.pdf',pdfIssue:'OCR nodig'}).total,null);
console.log('PASS: NL/EN amounts, tax, document IDs, dates, quote, HTML, scanned PDF fallback');
