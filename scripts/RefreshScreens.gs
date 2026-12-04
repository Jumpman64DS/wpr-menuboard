// Bound to the TV Ad Manager spreadsheet.
// The GitHub token lives in Script Properties under GITHUB_TOKEN, never in a cell.
//
// One-time setup after pasting this file: select setupDashboardButtons and click Run.
var REPO = 'Jumpman64DS/wpr-menuboard';
var PAGES = 'https://jumpman64ds.github.io/wpr-menuboard/dashboard-buttons/';
var RAW = 'https://raw.githubusercontent.com/Jumpman64DS/wpr-menuboard/main/dashboard-buttons/';
var WORKFLOWS = [
  ['tv-ads-sync.yml', 'TV ads', 'B12', 'C12'],
  ['family-room-photos.yml', 'Family Room photos', 'B13', 'C13']
];
var BUTTONS = [
  ['wpr-menu-board.png', 'openWpr', 5],
  ['cpr-marketing.png', 'openCpr', 6],
  ['cpr-family-room.png', 'openFamilyRoom', 7],
  ['test-screen.png', 'openTest', 8],
  ['refresh-screens.png', 'refreshScreens', 9]
];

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
    .addItem('Set up red buttons', 'setupDashboardButtons')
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
  sheet.setColumnWidth(1, 560);
  var row;
  for (row = 5; row <= 9; row++) sheet.setRowHeight(row, 112);
  sheet.getRange('A2').setValue('Click a red button. The link beside it still works. If a screen does not open, allow pop-ups for docs.google.com.');
  var missing = [], i, spec, blob, image;
  for (i = 0; i < BUTTONS.length; i++) {
    spec = BUTTONS[i];
    blob = fetchButton_(spec[0]);
    if (!blob) { missing.push(spec[0]); continue; }
    image = sheet.insertImage(blob, 1, spec[2], 0, 0);
    image.setAltTextTitle('dashboard-button');
    image.setAltTextDescription(spec[1]);
    image.setWidth(560);
    image.setHeight(112);
    image.assignScript(spec[1]);
  }
  if (missing.length) {
    ui.alert('Refresh Screens', 'Could not download ' + missing.join(', ') + '. Wait a minute and run Set up red buttons again.', ui.ButtonSet.OK);
    return;
  }
  ui.alert('Refresh Screens', 'The red buttons are on the Dashboard. Click one to open a screen. Allow pop-ups for docs.google.com.', ui.ButtonSet.OK);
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
