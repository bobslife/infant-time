# 웹과 iOS 운영 가이드

npm workspaces를 사용합니다. 명령은 저장소 루트에서 실행합니다. 처음 설치하거나 잠금 파일이 바뀌면 `npm ci`를 실행합니다.

## 코드 위치

| 경로 | 역할 |
| --- | --- |
| `apps/web` | React 화면, 상태 관리 훅, Vite, PWA, 미리보기 |
| `apps/ios` | Capacitor 설정, 위젯 번들 빌드, iOS 버전, 업로드 설정 |
| `apps/ios/native/App` | Xcode 프로젝트, Swift 플러그인, 위젯, Live Activity |
| `packages/shared` | 공통 타입과 프로필 이미지. 웹에서는 `public/images` 심볼릭 링크로 기존 주소 유지 |
| `packages/core` | 수면과 수유 집계, 시간 계산, 로컬 저장소 |
| `packages/supabase` | 클라이언트와 데이터 조회 및 저장 |
| `packages/widget` | 요약 형식, 앱 브리지, App Intent가 호출하는 동작 |
| `supabase` | 서버 마이그레이션과 Edge Functions |

공통 패키지는 앱을 가져오지 않습니다. 앱은 `@infant-time/core/summary`처럼 패키지 이름으로 코드를 가져옵니다. 루트 `.env.local`을 양쪽 빌드에서 사용합니다. 클라이언트에 포함할 수 있는 공개 값만 `VITE_` 및 `NEXT_PUBLIC_` 변수에 넣습니다.

## 웹

1. `npm run dev`로 개발합니다. `npm run version:web -- patch`는 웹 버전과 루트 잠금 파일을 갱신합니다. 필요하면 patch 대신 명시적 버전을 줍니다.
2. `npm run build:web`으로 `apps/web/dist`를 만들고 `npm run preview`로 확인합니다. 배포된 웹 버전은 `/version.json`에서 확인합니다.
3. Vercel 프로젝트 루트를 저장소 최상위로 유지합니다. `vercel.json`에서 웹 빌드와 출력 경로를 지정합니다. Git 연동 배포 시 이전 배포 SHA와 비교해 iOS 전용 변경을 건너뜁니다. 이전 SHA를 확인할 수 없거나 공통 패키지, 잠금 파일 등이 바뀌면 웹을 빌드합니다. [Vercel ignoreCommand](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand)에서 종료 코드 규칙을 확인할 수 있습니다.
4. 수동 운영 배포가 필요하면 Vercel CLI로 로그인하고 대상 프로젝트를 확인한 다음 `npm run deploy:web`을 실행합니다. 이 명령은 실제 운영 사이트를 변경합니다.

## iOS

1. macOS와 Xcode가 필요합니다. `npm run build:ios`는 위젯 JS를 준비하고 Capacitor를 동기화한 뒤 서명 없이 Debug 빌드를 확인합니다. 실기기는 `npm run cap:run:ios` 또는 `npm run cap:sync:remote` 후 `npm run cap:open:ios`로 실행합니다.
2. 앱과 위젯은 `apps/ios/Version.xcconfig`를 공유합니다. 예를 들어 `npm run version:ios -- 1.0.11 2`는 마케팅 버전과 빌드 번호를 설정합니다. 같은 버전을 다시 업로드할 때는 새 빌드 번호를 사용합니다. 웹의 최소 지원 앱 버전은 별도 정책이며 `apps/web/src/lib/appUpdate.ts`에서 관리합니다.
3. `npm run archive:ios`는 운영 주소 동기화 및 검사를 거쳐 서명된 Release 아카이브를 `apps/ios/build/App.xcarchive`에 생성합니다. `npm run check:ios`로 서명, 앱과 위젯의 버전, 번들 ID, 서버 주소 및 위젯 JS를 확인합니다.
4. `npm run deploy:ios`는 위 검사를 거쳐 기존 아카이브를 App Store Connect에 업로드합니다. 업로드 권한과 Xcode 서명 설정이 필요합니다. 소스 변경 후에는 먼저 아카이브를 다시 생성합니다. 심사 제출과 출시 결정은 별도입니다.

## 웹과 네이티브의 호환성

운영 앱은 `https://infant-time.vercel.app`을 열며, 수면 버튼이 실행하는 `widget-actions.js`는 설치한 앱에 들어 있습니다. 웹을 배포해도 이미 설치된 위젯 코드는 바뀌지 않습니다. 공통 데이터 형식을 바꾸면 이전 앱에서도 읽을 수 있게 필드를 추가하고 양쪽을 검증합니다. 앱에 포함된 동작을 바꾸려면 iOS도 다시 배포합니다.

새 웹 화면을 배포 전에 기기에서 확인하려면 `npm run build:web` 후 `CAP_SERVER_URL="" npm run cap:sync`를 실행하고 Xcode에서 실행합니다. 로컬 웹뷰의 로그인 저장소는 운영 주소와 다릅니다. 확인 후 `npm run cap:sync:remote`와 `npm run cap:check:remote`를 실행하고 앱을 다시 설치합니다.

`npm run build`는 웹과 위젯 JS를 빌드합니다. `npm test`는 기능 테스트와 워크스페이스 의존성 검사를 실행합니다. Swift 컴파일은 `npm run build:ios`에서 수행합니다.
