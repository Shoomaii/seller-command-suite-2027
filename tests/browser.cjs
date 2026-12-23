// Optional release check. Run after npm run package, from the repository root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const largeCsv = 'Channel,Sale Price,Item\n' + 'eBay,12,Watch\n'.repeat(201);
const rows = '#ledgerTable tbody tr';
const fileUrl = name => pathToFileURL(path.resolve(name)).href;

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  return fs.readFileSync(await file.path(), 'utf8');
}

async function check(browser, dir) {
  const errors = [];
  async function fresh(width) {
    const page = await browser.newPage({ offline: true, viewport: { width, height: 800 } });
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(5000);
    return page;
  }
  const p = await fresh(1280);
  await p.goto(fileUrl(path.join(dir, 'START-HERE.html')));
  await p.click('a.card');
  const paid = p.url();
  assert.ok(await p.isDisabled('#btnExportCsv'));
  await p.click('#btnSample');
  assert.equal(await p.locator(rows).count(), 8);
  await p.click('details summary');
  await p.selectOption('#ebayStore', 'basic');
  await p.fill('#taxRate', '18');
  assert.ok(await p.isDisabled('#btnExportMd'));
  await p.click('#btnRun');
  const project = await download(p, '#btnSaveProject');
  const expected = await p.innerText('#batchKpis');
  const m = await fresh(320);
  await m.goto(paid);
  const load = buffer => m.setInputFiles('#projectFile', {
    name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(buffer)
  });
  await load(project);
  await m.waitForSelector('#resultsArea');
  assert.equal(await m.innerText('#batchKpis'), expected);
  assert.equal(await m.inputValue('#ebayStore'), 'basic');
  assert.equal(await m.inputValue('#taxRate'), '18');
  assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await load('{"version":1}');
  await m.waitForSelector('#batchError');
  assert.equal(await m.inputValue('#csvInput'), JSON.parse(project).csv);
  await m.fill('#csvInput', '');
  const blank = await download(m, '#btnSaveProject');
  await m.click('#btnSample');
  await load(blank);
  await m.waitForSelector('#resultsArea', {state: 'hidden'});
  for (const id of ['#btnExportCsv', '#btnExportMd']) assert.ok(await m.isDisabled(id));
  await m.reload();
  assert.equal(await m.inputValue('#csvInput'), '');

  await p.setInputFiles('#csvFile', path.join(dir, 'templates/2027-reseller-sales-template.csv'));
  await p.waitForFunction(sel => document.querySelectorAll(sel).length === 4, rows);
  await p.evaluate(csv => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([csv], 'etsy.csv'));
    document.querySelector('#csvInput').dispatchEvent(new DragEvent('drop', {dataTransfer}));
  }, fs.readFileSync('tests/fixtures/etsy-statement.csv', 'utf8'));
  await p.waitForFunction(sel => document.querySelectorAll(sel).length === 2, rows);
  assert.match(await p.locator(rows).first().innerText(), /1001.*\$4\.16/);
  const accountant = await download(p, '#btnExportCsv');
  assert.match(accountant, /,4\.16,/);
  assert.match(await download(p, '#btnExportMd'), /Schedule C helper/);
  await p.click('#btnSample');
  await p.reload();
  assert.equal(await p.locator(rows).count(), 2);
  for (const name of ['ebay-transactions', 'whatnot-orders']) {
    const file = 'tests/fixtures/' + name + '.csv';
    await p.setInputFiles('#csvFile', file);
    await p.waitForFunction(csv => document.querySelector('#csvInput').value === csv,
      fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
    assert.ok(await p.isEnabled('#btnExportCsv'));
    assert.ok(await p.locator(rows).count() > 0);
  }
  // The user's newer edit must win even when a file read resolves late.
  await p.evaluate(async text => {
    let finish;
    const data = new DataTransfer();
    const file = new File([], 'late.json');
    file.text = () => new Promise(resolve => { finish = resolve; });
    data.items.add(file);
    const input = document.querySelector('#projectFile');
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
    const field = document.querySelector('#csvInput');
    field.value = 'unsaved';
    field.dispatchEvent(new Event('input'));
    finish(text);
    await Promise.resolve();
  }, project);
  assert.equal(await p.inputValue('#csvInput'), 'unsaved');
  await p.fill('#csvInput', 'Channel,Sale Price\neBay,"3');
  await p.click('#btnRun');
  assert.ok(await p.isVisible('#batchError'));
  assert.ok(await p.isDisabled('#btnExportCsv'));
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw Error('quota'); }; });
  await p.fill('#csvInput', largeCsv);
  await p.click('#btnRun');
  assert.ok(await p.isVisible('#storageWarning'));
  assert.equal(await p.locator(rows).count(), 200);
  await p.click('#btnMore');
  assert.equal(await p.locator(rows).count(), 201);
  assert.equal((await download(p, '#btnExportCsv')).trim().split('\n').length, 202);
  assert.equal(JSON.parse(await download(p, '#btnSaveProject')).csv, largeCsv);

  // The project loader is a real button, so it can be reached and opened from the keyboard.
  await p.focus('#btnLoadProject');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Enter')]);
  assert.ok(chooser);
  // A workbook saved as .xlsx gets a save-as-CSV message, not $0 rows.
  await p.setInputFiles('#csvFile', { name: 'orders.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004\u0014\u0000binary') });
  await p.waitForSelector('#batchError:not(.hidden)');
  assert.match(await p.innerText('#batchError'), /spreadsheet workbook/);
  assert.ok(await p.isHidden('#resultsArea'));
  assert.ok(await p.isDisabled('#btnExportCsv'));
  // A Shopify orders export counts each order once at Shopify rates.
  await p.fill('#csvInput', ['Name,Financial Status,Created at,Subtotal,Shipping,Taxes,Lineitem quantity,Lineitem name',
    '#1001,paid,2027-01-04 10:00:00 -0800,40.00,5.00,3.20,1,Hat',
    '#1001,,2027-01-04 10:00:00 -0800,,,,1,Scarf'].join('\n'));
  await p.click('#btnRun');
  assert.equal(await p.locator(rows).count(), 1);
  assert.match(await p.locator(rows).first().innerText(), /Shopify.*\$45\.00.*\$1\.70/s);
  assert.match(await p.innerText('#batchWarn'), /Shopify orders export/);

  const header = 'Name,Financial Status,Subtotal,Lineitem name,Channel';
  const paidOrder = '#42,paid,40,Hat,Shopify';
  await p.fill('#csvInput', [header, '#42,,,Scarf,', paidOrder, '#43,pending,50,Coat,Shopify'].join('\n'));
  await p.click('#btnRun');
  assert.match(await p.innerText('#batchWarn'), /uncollected/);
  assert.equal((await download(p, '#btnExportCsv')).trim().split('\n').length, 2);
  await p.fill('#csvInput', [header, paidOrder, '#43,partially_refunded,50,Coat,Shopify'].join('\n'));
  await p.click('#btnRun');
  assert.match(await p.innerText('#batchError'), /Shopify line 3/);
  assert.ok(await p.isHidden('#resultsArea'));
  for (const id of ['#btnExportCsv', '#btnExportMd']) assert.ok(await p.isDisabled(id));

  const free = await fresh(320);
  await free.goto(fileUrl('public/index.html'));
  await free.fill('#sPrice', '10');
  const channels = await free.locator('#sChannel option').evaluateAll(opts => opts.map(o => o.value));
  assert.ok(channels.length >= 9);
  for (const id of channels) {
    await free.selectOption('#sChannel', id);
    const kpis = await free.innerText('#singleKpis');
    assert.match(kpis, /\$/);
    assert.doesNotMatch(kpis, /NaN|Infinity/);
  }
  await free.fill('#csvInput', largeCsv);
  await free.click('#btnRun');
  assert.equal(await free.locator(rows).count(), 15);
  assert.match(await free.innerText('#previewNotice'), /15 of 201/);
  assert.equal(await free.evaluate(() => typeof toAccountantCsv), 'undefined');
  assert.equal(await free.getAttribute('#btnBuySuite', 'href'), require('../suite.config.json').checkoutUrl);
  await free.evaluate(() => {
    window.checkoutClicks = [];
    window.open = url => window.checkoutClicks.push(url);
  });
  for (const id of ['#btnExportCsv', '#btnExportMd', '#btnSaveProject']) await free.click(id);
  assert.deepEqual(await free.evaluate(() => window.checkoutClicks),
    Array(3).fill(require('../suite.config.json').checkoutUrl));
  assert.deepEqual(errors, []);
  console.log('Offline ZIP and preview passed, channels checked:', channels.length);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'workbench-'));
  let browser;
  try {
    execFileSync('python3', ['-m', 'zipfile', '-e', 'release/2027-seller-profit-fee-workbench.zip', dir]);
    browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    await check(browser, dir);
  } finally {
    await browser?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
