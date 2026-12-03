// Bound to the TV Ad Manager spreadsheet. The GitHub token lives in
// Script Properties under GITHUB_TOKEN, never in a cell.
var REPO = 'Jumpman64DS/wpr-menuboard';
var WORKFLOWS = [
  ['tv-ads-sync.yml', 'TV ads', 'B12', 'C12'],
  ['family-room-photos.yml', 'Family Room photos', 'B13', 'C13']
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Screens')
    .addItem('Refresh Screens', 'refreshScreens')
    .addToUi();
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
      var item = WORKFLOWS[j];
      if (sheet.getRange(item[3]).getValue() !== 'Running') continue;
      var state = latestRun_(token, item[0]);
      if (state === 'success') sheet.getRange(item[3]).setValue('Success');
      else if (state === 'failure' || state === 'cancelled') sheet.getRange(item[3]).setValue('Failed');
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
