# Codex 77 Desktop

[OpenAI Codex CLI](https://github.com/openai/codex)를 **직접 운영하는 LLM 서버**(OpenAI 호환 API)와 함께 쓰는 Windows용 데스크톱 GUI입니다.

![Codex 77 Desktop 화면](docs/main.png)

> 비공식 프로젝트입니다. OpenAI와 관련이 없으며, Codex CLI는 OpenAI의 Apache-2.0 오픈소스를 그대로 내려받아 사용합니다.

## 기능

- **서버 주소·API 키 설정**: 처음 실행하면 연결 창이 뜹니다. 왼쪽 아래 연결 상태(⚙)를 눌러 언제든 바꿀 수 있습니다.
  - "이 PC에 저장"을 켜면 주소와 키를 **Windows DPAPI(현재 사용자 계정 전용 암호화)** 로 암호화해 `%LOCALAPPDATA%\Codex77-Desktop\account.dat` 에 저장하고, 다음 실행 때 자동으로 연결합니다.
  - 끄면 앱이 실행되는 동안 메모리에만 둡니다. "저장된 연결 삭제"로 저장 파일을 지울 수 있습니다.
  - 키가 필요 없는 서버(로컬 llama.cpp, LM Studio 등)는 키 칸을 비워 두면 됩니다.
- **모델 자동 등록**: 서버의 `/v1/models` 목록을 읽어 모델 선택 목록에 넣습니다. 서버에 로드된 모델을 기본으로 고릅니다.
- **프로젝트 폴더 작업**: 폴더를 연결하면 Codex CLI가 파일 수정과 명령 실행을 합니다(`workspace-write` 샌드박스).
- **대화 목록**: 최근, 폴더별, 그룹별로 볼 수 있습니다.
- **추론 예산**: Low 2K, Medium 4K, High 8K, XHigh 16K 토큰을 단계마다 적용합니다(`reasoning_budget_tokens`).
- **웹 도구**: 검색, 페이지 읽기, 시세 조회를 씁니다. 검색어는 외부로 전송되며 끌 수 있습니다.
- **기타**: 이미지 첨부(비전 모델), MCP 서버 연결을 지원합니다.

## 사용법

### 1. 서버 연결

![서버 연결 창](docs/connect.png)

1. 처음 실행하면 연결 창이 뜹니다.
2. **서버 주소**를 입력합니다. `https://llm.example.com` 처럼 쓰면 되고, 끝의 `/v1` 은 있어도 없어도 됩니다.
3. 필요하면 **API 키**를 입력하고 **연결하기**를 누릅니다.
4. **이 PC에 저장**을 켜 두면 다음부터 자동으로 연결됩니다.

주소나 키를 바꾸려면 왼쪽 아래 연결 상태(⚙)를 누르세요.

### 2. 작업하기

- **일반 채팅**: 폴더 없이 바로 질문합니다.
- **프로젝트 작업**: **프로젝트 열기**로 폴더를 연결한 뒤 "기능을 추가하고 테스트까지 돌려줘" 처럼 요청합니다. Codex CLI가 파일을 수정하고 명령을 실행하며, 실행한 명령과 결과는 펼쳐서 볼 수 있습니다.
- **모델**: 오른쪽 위 목록에서 고릅니다. 서버의 모델 목록이 자동으로 들어옵니다.
- **추론 예산**: 입력창의 `Medium · 4,096` 목록에서 바꿉니다. 원인 추적처럼 어려운 작업은 High나 XHigh가 좋습니다.
- **대화 정리**: 왼쪽 목록을 최근·폴더·그룹으로 볼 수 있고, 그룹 보기에서 대화를 끌어 묶을 수 있습니다.
- **웹 검색**: 입력창 아래에서 자동, 항상, 끄기를 고릅니다.
- **중지**: 작업 중에는 보내기 버튼이 ■ 로 바뀌며, 누르면 멈춥니다.

## 서버 요구 사항

- OpenAI 호환 `GET /v1/models`, `POST /v1/responses`(스트리밍), `POST /v1/chat/completions`
- 인증이 있다면 `Authorization: Bearer <키>`

## 설치

PowerShell에서 실행합니다.

```powershell
git clone https://github.com/IPA321/ai_agent
cd ai_agent
powershell -ExecutionPolicy Bypass -File install.ps1
```

설치 스크립트는 다음을 합니다.

1. npm 레지스트리에서 `@openai/codex`(win32-x64)와 `node-win-x64`를 내려받습니다.
2. 내려받은 파일과 GUI를 `%LOCALAPPDATA%\Codex77-Desktop` 에 넣습니다.
3. 바탕화면에 **Codex 77 Desktop** 바로가기를 만듭니다.

다시 실행하면 업데이트됩니다. 대화 기록과 저장된 연결은 유지됩니다.

옵션:

| 옵션 | 설명 |
|---|---|
| `-CodexVersion 0.177.4` | Codex CLI 버전 |
| `-NodeVersion 24.18.0` | Node.js 버전 |
| `-PackageDir <폴더>` | 내려받지 않고 폴더 안의 `codex.tgz` / `node.tgz` 사용 |
| `-NoShortcut` | 바로가기를 만들지 않음 |

## 구조

| 파일 | 역할 |
|---|---|
| `gui/app.cjs` | 로컬 HTTP 서버(127.0.0.1:18192), 세션 관리, Codex CLI 실행 |
| `gui/remote.cjs` | LLM 서버 연결, 주소·키 저장(DPAPI) |
| `gui/live.cjs` | Codex CLI → LLM 서버 중계, 스트림 표시, 추론 예산 적용 |
| `gui/run.cjs` | `codex exec` 실행, 모델 카탈로그 등록 |
| `gui/ui.js`, `index.html`, `style.css` | 화면 |
| `gui/web.cjs`, `tools.cjs` | 웹 검색, 시세 등 내장 도구(MCP) |
| `models_template.json` | 모델 카탈로그 기본 틀. 서버 모델이 여기에 자동으로 추가됩니다. |

## 보안 메모

- GUI는 `127.0.0.1` 에서만 열리고, 실행할 때마다 새 세션 토큰이 필요합니다.
- API 키는 화면이나 대화에 표시하지 않고, LLM 서버로 가는 요청 헤더에만 넣습니다.
- 대화 내용, 첨부, 프로젝트에서 읽은 파일은 설정한 LLM 서버로 전송됩니다. 신뢰하는 서버만 연결하세요.

## 라이선스

MIT (이 저장소의 GUI 코드).

- Codex CLI: OpenAI, Apache-2.0
- markdown-it: MIT (`gui/markdown-it.LICENSE.txt`)
