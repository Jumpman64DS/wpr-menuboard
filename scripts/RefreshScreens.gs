// Bound to the TV Ad Manager spreadsheet.
// The GitHub token lives in Script Properties under GITHUB_TOKEN, never in a cell.
//
// One paste, then run setupDashboardButtons once. That paints this tab and places the buttons.
// Last refresh stays in B12:C13, which is also where the Sunday sync writes.
var REPO = 'Jumpman64DS/wpr-menuboard';
var PAGES = 'https://jumpman64ds.github.io/wpr-menuboard/dashboard-buttons/';
var RAW = 'https://raw.githubusercontent.com/Jumpman64DS/wpr-menuboard/main/dashboard-buttons/';
var WORKFLOWS = [
  ['tv-ads-sync.yml', 'TV ads', 'B12', 'C12'],
  ['family-room-photos.yml', 'Family Room photos', 'B13', 'C13']
];
// Columns A+B+C = 1016. Two 460px buttons, 24px apart, inset 36px.
var COL_A = 330, COL_B = 370, COL_C = 316;
var BTN_W = 460, BTN_H = 132, BTN_GAP = 24, BTN_PAD = 36, BTN_Y = 8;
var REF_W = BTN_W * 2 + BTN_GAP, REF_H = 108;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Screens')
    .addItem('WPR Menu Board', 'openWpr')
    .addItem('CPR Marketing', 'openCpr')
    .addItem('CPR Family Room', 'openFamilyRoom')
    .addItem('Test Screen', 'openTest')
    .addSeparator()
    .addItem('Refresh Screens', 'refreshScreens')
    .addSeparator()
    .addItem('Set up dashboard', 'setupDashboardButtons')
    .addToUi();
}

function openWpr() { openScreen_('https://jumpman64ds.github.io/wpr-menuboard/', 'WPR Menu Board'); }
function openCpr() { openScreen_('https://jumpman64ds.github.io/wpr-menuboard/cpr/', 'CPR Marketing'); }
function openFamilyRoom() { openScreen_('https://jumpman64ds.github.io/wpr-menuboard/cpr/family-room/', 'CPR Family Room'); }
function openTest() { openScreen_('https://jumpman64ds.github.io/wpr-menuboard/test.html', 'Test Screen'); }

function openScreen_(url, title) {
  var page = HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html><head><base target="_blank"><meta charset="utf-8">' +
    '<style>body{font:16px Arial,sans-serif;margin:18px;color:#222}a{color:#9d0c18;font-weight:700}</style></head><body>' +
    '<p id="msg">Opening ' + title + '.</p>' +
    '<p><a href="' + url + '" target="_blank" rel="noopener">Open ' + title + '</a></p>' +
    '<script>' +
    'var opened=window.open(' + JSON.stringify(url) + ',"_blank","noopener");' +
    'if(opened){google.script.host.close();}' +
    'else{document.getElementById("msg").textContent="The new tab was blocked. Use the link below, and allow pop-ups for docs.google.com.";}' +
    '</script></body></html>'
  ).setWidth(480).setHeight(160);
  SpreadsheetApp.getUi().showModelessDialog(page, title);
}

function setupDashboardButtons() {
  var ui = SpreadsheetApp.getUi();
  var sheet = SpreadsheetApp.getActive().getSheetByName('Dashboard');
  if (!sheet) {
    ui.alert('The Dashboard tab was not found.');
    return;
  }
  removeDashboardButtons_(sheet);
  paintDashboard_(sheet);
  var missing = placeDashboardButtons_(sheet);
  if (missing.length) {
    ui.alert('TV Ad Manager', 'The page is styled, but these buttons did not download: ' + missing.join(', ') + '. Wait a minute and run setupDashboardButtons again.', ui.ButtonSet.OK);
    return;
  }
  ui.alert('TV Ad Manager', 'The dashboard is ready. Reload the sheet, then click a button. Allow pop-ups for docs.google.com.', ui.ButtonSet.OK);
}

function paintDashboard_(sheet) {
  var heights = {1: 86, 2: 40, 3: 30, 4: 18, 5: 148, 6: 14, 7: 148, 8: 14, 9: 124, 10: 46, 11: 30, 12: 34, 13: 34, 14: 16, 15: 40, 16: 12, 17: 22, 18: 24, 19: 24};
  var row;
  sheet.setHiddenGridlines(true);
  sheet.setColumnWidth(1, COL_A);
  sheet.setColumnWidth(2, COL_B);
  sheet.setColumnWidth(3, COL_C);
  for (row = 1; row <= 19; row++) sheet.setRowHeight(row, heights[row]);

  var page = sheet.getRange('A1:L40');
  page.setBackground('#EFE2CF');
  page.setFontColor('#4A1F14');
  page.setFontFamily('Oswald');
  page.setFontSize(12);
  page.setFontWeight('normal');
  page.setVerticalAlignment('middle');
  page.setHorizontalAlignment('center');
  page.setWrap(false);

  sheet.getRange('A1:C30').breakApart();
  sheet.getRange('A1:C9').clearContent();
  sheet.getRange('A10:C11').clearContent();
  sheet.getRange('A12:A13').clearContent();
  sheet.getRange('A14:C30').clearContent();

  sheet.getRange('A1').setValue('TV AD MANAGER');
  sheet.getRange('A2').setValue('WENTZVILLE & COTTLEVILLE SCREENS');
  sheet.getRange('A3').setValue('\u2605      \u2605      \u2605');
  sheet.getRange('A10').setValue('Last Refresh');
  sheet.getRange('A11:C11').setValues([['What ran', 'When (Central time)', 'Result']]);
  sheet.getRange('A12').setValue('TV ads');
  sheet.getRange('A13').setValue('Family Room photos');
  sheet.getRange('A15').setValue('Changed an ad on the WPR or CPR tab? Press Refresh Screens. TVs update within about 10 minutes.');
  sheet.getRange('A17').setValue('Backup links');
  sheet.getRange('A18').setFormula('=HYPERLINK("https://jumpman64ds.github.io/wpr-menuboard/","WPR Menu Board")');
  sheet.getRange('B18').setFormula('=HYPERLINK("https://jumpman64ds.github.io/wpr-menuboard/cpr/","CPR Marketing")');
  sheet.getRange('C18').setFormula('=HYPERLINK("https://jumpman64ds.github.io/wpr-menuboard/cpr/family-room/","CPR Family Room")');
  sheet.getRange('A19').setFormula('=HYPERLINK("https://jumpman64ds.github.io/wpr-menuboard/test.html","Test Screen")');
  keepStatus_(sheet.getRange('B12'));
  keepStatus_(sheet.getRange('C12'));
  keepStatus_(sheet.getRange('B13'));
  keepStatus_(sheet.getRange('C13'));

  sheet.getRange('A1:C1').merge();
  sheet.getRange('A2:C2').merge();
  sheet.getRange('A3:C3').merge();
  sheet.getRange('A10:C10').merge();
  sheet.getRange('A15:C15').merge();
  sheet.getRange('A17:C17').merge();
  sheet.getRange('A19:C19').merge();

  var banner = sheet.getRange('A1:C1');
  banner.setBackground('#A51C2B');
  banner.setFontFamily('Rye');
  banner.setFontSize(36);
  banner.setFontColor('#F3E6D2');
  banner.setFontWeight('normal');
  banner.setBorder(false, false, true, false, false, false, '#7E1420', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  var subtitle = sheet.getRange('A2:C2');
  subtitle.setFontFamily('Oswald');
  subtitle.setFontSize(16);
  subtitle.setFontWeight('bold');
  subtitle.setFontColor('#A51C2B');

  var stars = sheet.getRange('A3:C3');
  stars.setFontSize(14);
  stars.setFontColor('#D59A63');

  var box = sheet.getRange('A10:C13');
  box.setBackground('#F7EEE1');
  box.setBorder(true, true, true, true, false, false, '#D59A63', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  var title = sheet.getRange('A10:C10');
  title.setFontFamily('Rye');
  title.setFontSize(20);
  title.setFontColor('#A51C2B');
  title.setFontWeight('normal');

  var headers = sheet.getRange('A11:C11');
  headers.setFontFamily('Oswald');
  headers.setFontSize(12);
  headers.setFontWeight('bold');
  headers.setFontColor('#A51C2B');

  var rows = sheet.getRange('A12:C13');
  rows.setFontFamily('Oswald');
  rows.setFontSize(12);
  rows.setFontWeight('normal');
  rows.setFontColor('#4A1F14');

  var footer = sheet.getRange('A15:C15');
  footer.setFontFamily('Oswald');
  footer.setFontSize(11);
  footer.setFontColor('#4A1F14');
  footer.setWrap(true);
  footer.setVerticalAlignment('middle');

  var links = sheet.getRange('A17:C19');
  links.setFontFamily('Oswald');
  links.setFontSize(10);
  links.setFontColor('#4A1F14');
  links.setFontWeight('normal');
  sheet.getRange('A18:C19').setFontLine('underline');

  sheet.clearConditionalFormatRules();
  var results = sheet.getRange('C12:C13');
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Success').setFontColor('#2E7D32').setBold(true).setRanges([results]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Failed').setFontColor('#A51C2B').setBold(true).setRanges([results]).build()
  ]);
}

function keepStatus_(cell) {
  if (!cell.getDisplayValue()) cell.setValue('Not run yet');
}

function placeDashboardButtons_(sheet) {
  var rightOffset = BTN_PAD + BTN_W + BTN_GAP - COL_A;
  var specs = [
    ['wpr-menu-board.png', 'openWpr', 5, 1, BTN_PAD, BTN_W, BTN_H],
    ['cpr-marketing.png', 'openCpr', 5, 2, rightOffset, BTN_W, BTN_H],
    ['cpr-family-room.png', 'openFamilyRoom', 7, 1, BTN_PAD, BTN_W, BTN_H],
    ['test-screen.png', 'openTest', 7, 2, rightOffset, BTN_W, BTN_H],
    ['refresh-screens.png', 'refreshScreens', 9, 1, BTN_PAD, REF_W, REF_H]
  ];
  var missing = [], i, spec, blob, image;
  for (i = 0; i < specs.length; i++) {
    spec = specs[i];
    blob = fetchButton_(spec[0]);
    if (!blob) { missing.push(spec[0]); continue; }
    image = sheet.insertImage(blob, spec[3], spec[2], spec[4], BTN_Y);
    image.setAltTextTitle('dashboard-button');
    image.setAltTextDescription(spec[1]);
    image.setWidth(spec[5]);
    image.setHeight(spec[6]);
    image.assignScript(spec[1]);
  }
  return missing;
}

function removeDashboardButtons_(sheet) {
  var images = sheet.getImages(), i, title, script;
  for (i = images.length - 1; i >= 0; i--) {
    title = '';
    script = '';
    try { title = images[i].getAltTextTitle() || ''; } catch (err) {}
    try { script = images[i].getScript() || ''; } catch (err2) {}
    if (title === 'dashboard-button' || script === 'openWpr' || script === 'openCpr' || script === 'openFamilyRoom' || script === 'openTest' || script === 'refreshScreens') {
      images[i].remove();
    }
  }
}

function fetchButton_(name) {
  var urls = [PAGES + name, RAW + name], i, response, blob, bytes;
  for (i = 0; i < urls.length; i++) {
    response = UrlFetchApp.fetch(urls[i], { muteHttpExceptions: true, followRedirects: true });
    if (response.getResponseCode() !== 200) continue;
    blob = response.getBlob().setName(name);
    bytes = blob.getBytes();
    if (bytes.length > 8 && bytes[0] === -119 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return blob;
  }
  return null;
}

function refreshScreens() {
  var ui = SpreadsheetApp.getUi();
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) {
    ui.alert(
      'Refresh Screens is not set up yet.',
      'Someone with access to the GitHub repo needs to save a token in Script Properties as GITHUB_TOKEN. The token is not stored in the sheet.',
      ui.ButtonSet.OK
    );
    return;
  }
  var sheet = SpreadsheetApp.getActive().getSheetByName('Dashboard');
  var stamp = Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd hh:mm a') + ' CT';
  var started = 0;
  var problems = [];
  for (var i = 0; i < WORKFLOWS.length; i++) {
    var item = WORKFLOWS[i];
    var code = dispatch_(token, item[0]);
    if (code === 204) {
      started++;
      sheet.getRange(item[2]).setValue(stamp);
      sheet.getRange(item[3]).setValue('Running');
    } else {
      problems.push(item[1] + ' returned ' + code);
      sheet.getRange(item[2]).setValue(stamp);
      sheet.getRange(item[3]).setValue('Failed');
    }
  }
  if (!started) {
    ui.alert('Refresh Screens', problems.join('\n'), ui.ButtonSet.OK);
    return;
  }
  SpreadsheetApp.getActive().toast('Refresh started. The screens update in a few minutes.', 'Refresh Screens', 8);
  // The Sunday job writes Success or Failed too. This wait covers a manual run
  // even when the GitHub service account is not set up.
  for (var n = 0; n < 12; n++) {
    Utilities.sleep(20000);
    var pending = 0;
    for (var j = 0; j < WORKFLOWS.length; j++) {
      var run = WORKFLOWS[j];
      if (sheet.getRange(run[3]).getValue() !== 'Running') continue;
      var state = latestRun_(token, run[0]);
      if (state === 'success') sheet.getRange(run[3]).setValue('Success');
      else if (state === 'failure' || state === 'cancelled') sheet.getRange(run[3]).setValue('Failed');
      else pending++;
    }
    if (!pending) break;
  }
}

function dispatch_(token, workflow) {
  var url = 'https://api.github.com/repos/' + REPO + '/actions/workflows/' + workflow + '/dispatches';
  var response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    payload: JSON.stringify({ ref: 'main' })
  });
  return response.getResponseCode();
}

function latestRun_(token, workflow) {
  var url = 'https://api.github.com/repos/' + REPO + '/actions/workflows/' + workflow + '/runs?per_page=1';
  var response = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });
  if (response.getResponseCode() !== 200) return '';
  var runs = JSON.parse(response.getContentText()).workflow_runs || [];
  if (!runs.length) return '';
  var run = runs[0];
  if (run.status !== 'completed') return 'running';
  return run.conclusion || '';
}
