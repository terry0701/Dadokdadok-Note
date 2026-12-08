# 다독다독 (Reading & Study Note) — 독립 배포용 프로젝트

기존 가족용 `Dadokdadok`(Supabase DB / 책나무 / 펫)과 **코드·데이터가 100% 분리된 독립형 웹앱(PWA)**입니다.
로그인이나 DB 서버 없이 **사용자 각자의 스마트폰 내부(`localStorage`)에만 데이터가 저장**되므로, 하나의 Vercel 링크를 여러 지인에게 공유해도 데이터가 절대 섞이지 않습니다.

## 배포 방법 (Vercel 무료 배포 3분 완성)
1. GitHub에 새 비공개 저장소(예: `dadokdadok-note`)를 만들고 이 압축파일 안의 파일들을 업로드합니다.
2. [Vercel](https://vercel.com)에서 **Add New -> Project**를 눌러 방금 만든 저장소를 선택합니다.
3. **(선택) Environment Variables** 항목에 기존 다독다독에서 쓰시던 `KAKAO_REST_API_KEY` 값 하나만 넣어주시면 한글책 검색 정확도가 더욱 높아집니다. (안 넣어도 Google Books / OpenLibrary / Yes24 폴백으로 작동합니다.)
4. **Deploy** 버튼을 누르면 `https://원하는이름.vercel.app` 주소가 생성됩니다. 이 링크만 카카오톡으로 지인에게 보내주시면 끝입니다!
