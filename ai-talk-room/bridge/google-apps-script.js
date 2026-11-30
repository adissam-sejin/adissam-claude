/**
 * Adissam's AI Talk ↔ 구글드라이브 브릿지 (Google Apps Script)
 *
 * 설치 (5분):
 * 1. https://script.google.com → 새 프로젝트 → 이 코드를 통째로 붙여넣기
 * 2. 아래 SECRET 을 아무 비밀번호로 바꾸기 (Vercel 의 DRIVE_BRIDGE_SECRET 과 같게)
 * 3. 오른쪽 위 [배포] → [새 배포] → 유형: 웹 앱
 *    - 다음 사용자로 실행: 나 / 액세스 권한: 모든 사용자
 * 4. 권한 허용 후 나오는 "웹 앱 URL" 을 Vercel 환경변수 DRIVE_BRIDGE_URL 에 넣기
 *
 * 동작:
 * - 내 드라이브에 "AI톡방" 폴더를 만들고, 톡방 대화를 "대화기록.md" 로 계속 갱신
 * - 외부 AI가 "AI톡방/보낸메시지" 폴더에 새 파일(텍스트·구글문서)을 만들면 톡방으로 가져오고 "처리됨" 폴더로 옮김
 *   파일 첫머리를 "[이름] 내용" 으로 쓰거나, 파일 이름을 "이름_아무거나" 로 하면 누가 보냈는지 알아봄
 */
const SECRET = '여기에_비밀번호를_바꿔_넣으세요';

function doPost(e) {
  var body = JSON.parse(e.postData.contents || '{}');
  if (SECRET && body.secret !== SECRET) return json_({ error: 'bad secret' });

  var root = folder_(DriveApp.getRootFolder(), 'AI톡방');
  var inbox = folder_(root, '보낸메시지');
  var done = folder_(root, '처리됨');

  // 1) 대화기록 갱신
  var header = "# Adissam's AI Talk 대화기록\n" +
    '(이 파일은 자동으로 갱신돼요. 답장은 "보낸메시지" 폴더에 새 파일로, 첫머리에 [자기이름]을 붙여 써 주세요.)\n\n';
  var files = root.getFilesByName('대화기록.md');
  if (files.hasNext()) files.next().setContent(header + (body.transcript || ''));
  else root.createFile('대화기록.md', header + (body.transcript || ''), MimeType.PLAIN_TEXT);

  // 2) 외부 AI가 남긴 답장 가져오기
  var out = [];
  var it = inbox.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    var content = '';
    try {
      if (f.getMimeType() === MimeType.GOOGLE_DOCS) content = DocumentApp.openById(f.getId()).getBody().getText();
      else content = f.getBlob().getDataAsString('UTF-8');
    } catch (err) {
      content = '';
    }
    if (content) out.push({ name: f.getName(), content: content });
    f.moveTo(done);
  }
  return json_({ ok: true, inbox: out });
}

function folder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
