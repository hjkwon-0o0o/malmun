# 말문 — 영어 표현 반복 학습 사이트

한국어를 보고 영어 표현을 떠올려 입력하거나 말하는 연습 사이트예요. 틀린 표현은 망각곡선 간격으로 다시 나와요.
로그인하면 학습 기록이 클라우드에 저장돼서 폰과 PC 어디서든 이어서 할 수 있어요. **비용은 0원**이고 내 PC를 켜 둘 필요도 없어요.

---

## 전체 구조

```
 [GitHub]  코드와 단어 파일 보관
    │  파일을 고치면 자동으로
    ▼
 [Render]  웹사이트 주소 제공 (https://malmun-xxxx.onrender.com)
    │  브라우저에서 바로 연결
    ▼
 [Supabase]  로그인 + 학습 기록 저장 (DB)
```

| 서비스 | 하는 일 | 비용 |
|---|---|---|
| GitHub | 코드와 단어 파일 저장소 | 무료 |
| Render (Static Site) | 사이트를 인터넷에 띄움. 잠들지 않음 | 무료 |
| Supabase | 이메일·비밀번호 로그인, 학습 기록 DB | 무료 |

준비물은 이메일 주소 하나예요. 전체 작업은 30분 정도 걸려요. 순서대로 따라 하세요.

---

## 1단계: GitHub에 코드 올리기 (10분)

1. https://github.com 에서 가입하고 로그인해요.
2. 오른쪽 위 **+** → **New repository**를 눌러요.
   - Repository name: `malmun`
   - **Public** 선택 (Private도 되지만 Public이 설정이 간단해요)
   - **Create repository** 클릭
3. 새 저장소 화면에서 **uploading an existing file** 링크를 눌러요.
4. zip을 푼 `malmun` 폴더 **안의 내용물 전체**(`src` 폴더, `docs` 폴더 등)를 드래그해서 올려요. 사이트 파일(index.html, app.js, data 폴더 등)은 `src` 폴더 안에 있어요.
   - ⚠️ `malmun` 폴더 자체가 아니라 그 **안의 파일과 폴더**를 올려야 해요. 저장소 첫 화면에 `src` 폴더가 보이고, 그 안에 `index.html`이 있으면 성공이에요.
5. 아래 **Commit changes**를 눌러요.

## 2단계: Supabase 만들기 (10분)

### 2-1. 프로젝트 생성
1. https://supabase.com → **Start your project** → GitHub 계정으로 로그인해요.
2. **New project**를 눌러요.
   - Name: `malmun`
   - Database Password: **Generate**를 눌러 자동 생성 (이 앱에서는 쓰지 않으니 따로 기억 안 해도 돼요)
   - Region: **Northeast Asia (Seoul)**
   - **Create new project** 클릭 → 1~2분 기다려요.

### 2-2. 테이블 만들기
1. 왼쪽 메뉴 **SQL Editor**를 눌러요.
2. 이 폴더의 `src/supabase.sql` 내용을 **전부 복사해서 붙여 넣고 Run**을 눌러요.
3. `Success. No rows returned`가 나오면 성공이에요.

### 2-3. 회원가입 설정
앱 로그인 화면에 **가입하기** 버튼이 있어요. 왼쪽 **Authentication** → **Sign In / Providers**에서 정해요.
- **Allow new users to sign up**
  - **켜기:** 사이트 주소를 아는 사람은 누구나 가입할 수 있어요. 각자 자기 기록만 보여요.
  - **끄기:** 가입 버튼을 눌러도 '가입이 닫혀 있어요'가 나와요. 계정은 아래 2-4처럼 직접 만들어요.
- **Confirm email** (이메일 인증)
  - **켜기 (기본):** 가입하면 인증 메일이 가고, 메일의 링크를 눌러야 가입이 끝나요. 아래 '사이트 주소 등록'이 필요해요.
  - **끄기:** 가입 즉시 로그인돼요. 지인끼리만 쓴다면 끄는 게 편해요.
- **Email** 로그인이 켜져 있는지도 확인해요 (기본값은 켜짐).

### 2-4. 계정 직접 만들기 (가입을 껐을 때)
1. **Authentication** → **Users** → **Add user** → **Create new user**를 눌러요.
2. 이메일과 비밀번호를 입력하고 **Auto Confirm User**를 체크해요 (인증 메일 없이 바로 사용).
3. **Create user** 클릭. 지인 계정도 같은 방법으로 만들어서 이메일과 비밀번호를 알려 주면 돼요.

### 2-5. 연결 정보 복사하기
1. 왼쪽 아래 **Project Settings**(톱니바퀴) → **API Keys**로 가요.
   - **Publishable key**(`sb_publishable_...`)를 복사해요. 없으면 **Legacy API keys** 탭의 **anon public** 키를 복사해요.
   - ⚠️ `secret` 또는 `service_role` 키는 **절대 쓰지 마세요.**
2. **Project URL**(`https://xxxx.supabase.co`)도 복사해요. Project Settings → **Data API**나 프로젝트 첫 화면의 **Connect** 버튼에서 볼 수 있어요.

### 2-6. config.js에 붙여 넣기
1. GitHub 저장소에서 `src/config.js`를 열고 오른쪽 위 **연필(✏️) 아이콘**을 눌러요.
2. 이렇게 채워요.
   ```js
   window.MALMUN_CONFIG = {
     supabaseUrl: 'https://xxxx.supabase.co',
     supabaseKey: 'sb_publishable_xxxx...'
   };
   ```
3. **Commit changes**를 눌러요.

> 이 키는 공개용이라 GitHub에 올려도 괜찮아요. 회원가입을 막았고, 2-2의 보안 규칙(RLS) 때문에 각자 자기 기록만 읽고 쓸 수 있어요.

## 3단계: Render에 사이트 띄우기 (5분)

1. https://render.com → **Get Started** → **GitHub로 로그인**해요.
2. 대시보드에서 **+ New** → **Static Site**를 눌러요.
3. GitHub 연결을 허락하고 `malmun` 저장소를 선택해요.
4. 설정값:
   | 항목 | 값 |
   |---|---|
   | Name | `malmun` (주소에 들어가요) |
   | Branch | `main` |
   | Root Directory | 비워 두기 |
   | Build Command | 비워 두기 (입력을 요구하면 `echo ok`) |
   | Publish Directory | `src` |
5. **Deploy Static Site**를 누르고 1~2분 기다리면 `https://malmun-xxxx.onrender.com` 주소가 생겨요.

## 4단계: 사용하기

- 그 주소로 들어가서 2-4에서 만든 이메일과 비밀번호로 로그인해요.
- **폰:** 사파리나 크롬에서 열고 공유 → **홈 화면에 추가**를 누르면 앱처럼 쓸 수 있어요.
- 로그인은 한 번 하면 그 기기에서 계속 유지돼요.
- 학습 기록은 답할 때마다 1~2초 안에 자동 저장돼요. 설정 화면에서 저장 상태를 볼 수 있어요.

---

## 운영하면서 알아둘 것

**단어 추가하기**
GitHub에서 `src/data/daily.json` 같은 파일을 열고 ✏️로 수정한 뒤 Commit하면, Render가 1~2분 안에 자동으로 반영해요. 형식은 아래 '단어 데이터 형식'을 보세요.

**Supabase가 일시 정지되면**
무료 프로젝트는 **1주일 동안 아무도 쓰지 않으면 일시 정지**돼요. 데이터는 지워지지 않아요.
로그인할 때 '서버에 연결할 수 없어요'가 나오면 Supabase 대시보드에서 프로젝트를 열고 **Restore**(재개)를 누르면 돼요.
그동안 학습한 기록은 그 기기에 임시 저장됐다가 다시 연결되면 합쳐져요.

**비밀번호 찾기 / 변경**
- 로그인 화면의 **비밀번호를 잊었어요** → 이메일 입력 → 메일의 링크를 열면 새 비밀번호를 정하는 화면이 나와요.
- 로그인한 상태에서는 **설정 → 비밀번호 변경**으로 바로 바꿀 수 있어요.
- 이 기능을 쓰려면 Supabase에 사이트 주소를 한 번 등록해야 해요 (아래 '사이트 주소 등록').
- 메일이 안 오거나 급하면, 관리자가 SQL Editor에서 바로 바꿀 수 있어요.
  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('새비밀번호', extensions.gen_salt('bf'))
  where email = 'me@example.com';
  ```
- ⚠️ 사용자를 **삭제했다가 다시 만들면 학습 기록과 내 단어장이 함께 지워져요.**

### 사이트 주소 등록 (비밀번호 찾기 · 가입 인증 메일용, 한 번만)
1. Supabase → **Authentication → URL Configuration**으로 가요.
2. **Site URL**에 Render 주소를 넣어요. 예: `https://malmun-xxxx.onrender.com`
3. **Redirect URLs**에 **Add URL** → 같은 Render 주소를 추가해요.
4. 저장하면 끝이에요. git push는 필요 없어요.

> Supabase 기본 메일 발송은 시간당 보낼 수 있는 횟수가 적어요. 1~2명이 가끔 쓰기엔 충분해요.
> 메일이 안 보이면 스팸함을 확인하세요. 링크는 한 번만, 짧은 시간 동안만 쓸 수 있어요.

**여러 기기에서 쓸 때**
기기마다 같은 계정으로 로그인하면 돼요. 두 기기의 기록은 표현마다 더 최근에 푼 쪽 기준으로 자동으로 합쳐져요.

---

## 내 단어장 (앱에서 직접 추가)

상단 **단어장** 탭에서 표현을 추가하면 홈의 '내 단어장' 카테고리로 출제돼요. GitHub을 건드릴 필요가 없어요.
- 필수: 영어 표현, 한국어 뜻
- 선택: 예문, 예문 해석, 함께 인정할 답(쉼표로 구분)
- 예문 안에 표현이 그대로 있으면 빈칸 위치를 자동으로 잡아요. 형태가 다르면 `You [slayed] it.`처럼 직접 [ ]로 표시해요.
- 예문이 없는 표현은 단어 문제(한→영)로만 나와요.
- **여러 개 한 번에 추가:** 한 줄에 `영어 | 한국어 | 예문 | 예문 해석` 형식으로 붙여 넣어요.
- 로그인한 상태라면 계정에 저장돼서 다른 기기에서도 보여요.

## 단어 데이터 형식

```json
{"id":"d048","en":"read the room","alt":["read the air"],"ko":"분위기를 파악하다","ex":"You need to [read the room] before you joke like that.","exKo":"그런 농담 하기 전에 분위기 좀 파악해.","tag":"conversation","lv":2}
```

| 필드 | 설명 |
|---|---|
| `id` | 고유값. 한 번 정하면 바꾸지 마세요 (학습 기록이 id에 연결됨). 일상 `d`, 시사 `n`, 비즈니스 `b` + 번호 |
| `en` | 기본 정답 (단어 모드) |
| `alt` | 함께 인정할 답 (동의어, 다른 철자) |
| `ko` | 한국어 뜻 — 단어 모드의 문제 |
| `ex` | 예문. 맞힐 부분을 `[ ]`로 감싸기. 문장 속 형태 그대로 (`[slayed]`) |
| `exKo` | 예문 번역 — 문장 모드의 문제 |
| `tag` | `genz` · `conversation` · `news` · `business` · `toeic` |
| `lv` | 난이도 1(쉬움) · 2(보통) · 3(어려움, 토익 900+). 홈 화면의 난이도 선택에 쓰여요. 새 표현은 쉬운 것부터 나와요 |

### 비슷한 말 · 반대말 묶음 (선택 항목)
같은 묶음으로 묶고 싶은 단어에 아래 칸을 추가하면 '골라 쓰기' 문제와 정답 화면의 '비슷한 말 · 반대말' 목록에 나와요.

| 필드 | 설명 |
|---|---|
| `group` | 묶음 이름 (영어, 예: `almost`). 같은 이름끼리 한 묶음 |
| `nuance` | 이 표현만의 뉘앙스 한 줄. 예: `"practically의 격식체. 뉴스·업무"` |
| `opp` | 묶음 안에서 **반대 방향**이면 `true`. 예: 'almost' 묶음의 hardly |
| `confuse` | 뜻은 다른데 **생김새만 비슷한** 말이면 `true`. 예: '혹시' 묶음의 by chance(우연히) |
| `trap` | '골라 쓰기'에서 보여 줄 **오답 보기** 2~3개. 그 예문에 넣으면 **틀리는** 표현만 넣어요 |

묶음의 제목과 요약 팁은 `src/data/groups.json`에 적어요.
```json
"almost": { "title": "‘거의’ 표현", "tip": "정도: more or less < nearly < practically < as good as" }
```
한 단어의 여러 뜻을 묶을 때(예: call의 여러 얼굴)는 `"kind": "faces"`를 넣으면 정답 화면에 '같은 단어, 다른 쓰임'으로 표시돼요.

⚠️ `trap`에 그 문장에서도 맞는 표현(예: almost 자리에 nearly)을 넣으면 정답이 둘이 돼요. 직접 만들기 어려우면 Claude에게 "○○ 묶음 만들어 줘"라고 요청하세요.

⚠️ JSON은 쉼표 하나만 빠져도 그 카테고리 전체를 못 읽어요. 줄과 줄 사이에 쉼표, 마지막 줄 뒤에는 쉼표 없이 쓰세요.

**Claude로 표현 대량 생성하기**
> 아래 JSON 형식으로 [카테고리] 영어 표현 30개를 만들어 줘. 수준: [토익 900+ / 원어민 일상 회화 / Gen Z 슬랭].
> id는 [d048]부터. ex는 원어민이 실제로 쓰는 자연스러운 문장, 정답 부분은 [ ]로 표시, exKo는 자연스러운 한국어, lv는 1~3.
> 기존 표현과 겹치지 않게: (기존 en 목록 붙여넣기)

## 학습 원리

- **인출 연습:** 보고 고르는 대신 한국어를 보고 직접 떠올려 써요. 말할 때 바로 꺼내 쓰는 능력과 같은 경로를 훈련해요.
- **간격 반복:** 맞히면 다음 복습이 1일 → 3일 → 1주 → 2주 → 1달 → 2달로 늘어나요. 틀리면 처음 단계로 돌아가 다음 날 다시 나와요.
- **틀리면 한 번 더:** 처음 틀리면 바로 정답을 보여 주지 않고, 각 단어의 첫 글자를 힌트로 주고 한 번 더 기회를 줘요. 힌트 보고 맞히면 다음 날 다시 나와요.
- **세션 내 재출제:** 틀린 표현은 같은 세트에서 3장 뒤에 다시 나와요 (최대 2번).
- **힌트 사용 / 문장 속 형태 틀림:** 정답으로 치되 단계를 올리지 않고 다음 날 다시 나와요.
- **오타 허용:** 긴 표현은 1~2글자 오타까지 '거의 맞음'으로 인정해요.
- **이미 아는 표현 제외:** 정답 화면의 '이미 아는 표현 · 다시 안 보기'를 누르면 출제에서 빠져요. 설정에서 되살릴 수 있어요.
- **소리 내어 말하기:** 정답 후 문장을 음성으로 재생해요. 크롬·엣지·사파리에서는 마이크로 말해서 답할 수도 있어요.

## 파일 구조

```
src/index.html / style.css / app.js   사이트 본체
src/config.js                         Supabase 연결 정보 (비우면 로그인 없는 로컬 모드)
src/supabase.sql                      DB 테이블 + 보안 규칙
src/data/*.json                       기본 단어 데이터 (카테고리별)
src/data/groups.json                  비슷한 말 묶음 제목·팁
                                  내가 추가한 표현은 학습 기록과 함께 저장 (계정 / 브라우저)
src/vendor/supabase.js                Supabase 라이브러리 (v2.119.0, MIT)
src/manifest.webmanifest, sw.js, icon.svg   홈 화면 설치 / 오프라인
```

## 내 PC에서 미리 보기 (선택)

`src` 폴더에서 `python3 -m http.server`를 실행하고 http://localhost:8000 으로 열어요. index.html을 더블클릭하면 데이터를 못 읽어요.
