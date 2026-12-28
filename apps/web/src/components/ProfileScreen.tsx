import { FormEvent, useEffect, useState } from "react";
import { RecordExport } from "./RecordExport";
import { AdBanner } from "./ads/AdBanner";
import { AppUser, BabyGender, BabyProfile, CreateBabyInput, JoinBabyInput, UpdateBabyInput } from "@infant-time/shared/types";
import { formatAge, formatDateTime } from "@infant-time/core/time";
import { getInstalledAppVersion } from "../lib/appUpdate";

const genderOptions: Array<{ value: BabyGender; label: string; icon: string }> = [
  { value: "girl", label: "여아", icon: "/icons/girl.svg" },
  { value: "boy", label: "남아", icon: "/icons/boy.svg" },
];

interface ProfileScreenProps {
  suspendAds?: boolean;
  baby: BabyProfile;
  babies: BabyProfile[];
  user: AppUser;
  onCreateBaby: (input: CreateBabyInput) => Promise<void>;
  onUpdateBaby: (input: UpdateBabyInput) => Promise<void>;
  onJoinBaby: (input: JoinBabyInput) => Promise<void>;
  onSelectBaby: (babyId: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function ProfileScreen({
  suspendAds,
  baby,
  babies,
  user,
  onCreateBaby,
  onUpdateBaby,
  onJoinBaby,
  onSelectBaby,
  onSignOut,
  onDeleteAccount,
}: ProfileScreenProps) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isProfileEditOpen, setIsProfileEditOpen] = useState(false);
  const [addMode, setAddMode] = useState<"closed" | "create" | "join">("closed");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState(new Date().toISOString().slice(0, 10));
  const [gender, setGender] = useState<BabyGender>("girl");
  const [inviteCode, setInviteCode] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [installedAppVersion, setInstalledAppVersion] = useState<string | null>(null);
  const [isCheckingAppVersion, setIsCheckingAppVersion] = useState(true);
  const selectedGender = genderOptions.find((option) => option.value === baby.gender) ?? genderOptions[0];
  const canEditProfile = baby.ownerId === user.id;

  useEffect(() => {
    let isMounted = true;

    void (async () => {
      try {
        const version = await getInstalledAppVersion();
        if (isMounted) {
          setInstalledAppVersion(version);
        }
      } catch {
        if (isMounted) {
          setInstalledAppVersion(null);
        }
      } finally {
        if (isMounted) {
          setIsCheckingAppVersion(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  function handleInviteCodeChange(value: string) {
    setInviteCode(value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase());
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await onCreateBaby({ name: name.trim(), birthDate, gender });
      setName("");
      setGender("girl");
      setAddMode("closed");
      setIsPickerOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await onJoinBaby({ inviteCode });
      setInviteCode("");
      setAddMode("closed");
      setIsPickerOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSelectBaby(babyId: string) {
    await onSelectBaby(babyId);
    setIsPickerOpen(false);
    setAddMode("closed");
  }

  async function handleGenderChange(nextGender: BabyGender) {
    if (!canEditProfile || nextGender === baby.gender) {
      return;
    }

    setIsUpdatingProfile(true);
    try {
      await onUpdateBaby({
        id: baby.id,
        name: baby.name,
        birthDate: baby.birthDate,
        gender: nextGender,
      });
      setIsProfileEditOpen(false);
    } finally {
      setIsUpdatingProfile(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirmText !== "탈퇴") {
      return;
    }

    setIsDeletingAccount(true);
    try {
      await onDeleteAccount();
      setDeleteConfirmText("");
      setIsDeleteConfirmOpen(false);
    } finally {
      setIsDeletingAccount(false);
    }
  }

  return (
    <section className="screen-stack">
      <section className="panel profile-panel">
        <div className="section-heading">
          <div className="profile-heading-main">
            <p className="eyebrow">아기 프로필</p>
            <div className="profile-name-row">
              <h2 className="profile-baby-name">{baby.name}</h2>
              {canEditProfile ? (
                <button
                  className="profile-edit-button"
                  type="button"
                  onClick={() => setIsProfileEditOpen((current) => !current)}
                >
                  {isProfileEditOpen ? "수정 닫기" : "프로필 수정"}
                </button>
              ) : (
                <button className="profile-edit-button" type="button" onClick={() => setIsPickerOpen(true)}>
                  아이 변경
                </button>
              )}
            </div>
            <p className="profile-baby-meta">
              {formatAge(baby.birthDate)}
            </p>
          </div>
        </div>
        <div className="profile-list">
          <div>
            <span>생일</span>
            <strong>{baby.birthDate}</strong>
          </div>
          <div>
            <span>등록일</span>
            <strong>{formatDateTime(baby.createdAt)}</strong>
          </div>
          <div>
            <span>초대 코드</span>
            <strong>{baby.inviteCode}</strong>
          </div>
        </div>
        {canEditProfile && isProfileEditOpen ? (
          <div className="profile-inline-editor">
            <div>
              <span>성별 수정</span>
              <small>선택하면 바로 반영됩니다.</small>
            </div>
            <div className="gender-switch compact-gender-switch" role="radiogroup" aria-label="아기 성별">
              {genderOptions.map((option) => (
                <button
                  className={`gender-${option.value}${baby.gender === option.value ? " active" : ""}`}
                  disabled={isUpdatingProfile}
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={baby.gender === option.value}
                  onClick={() => void handleGenderChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button className="profile-switch-button profile-switch-inside" type="button" onClick={() => setIsPickerOpen(true)}>
              <img src="/icons/switch.svg" alt="" aria-hidden="true" />
              <span>아이 변경</span>
            </button>
          </div>
        ) : null}
      </section>
      <AdBanner placement="profile-bottom" suspended={suspendAds || isPickerOpen || isDeleteConfirmOpen || isProfileEditOpen} />
      <section className="panel">
        <div className="section-heading compact-heading">
          <div>
            <h2>계정</h2>
          </div>
        </div>
        <div className="profile-list">
          <div>
            <span>보호자 이름</span>
            <strong>{user.name ?? "이름 정보 없음"}</strong>
          </div>
          <div>
            <span>로그인 계정</span>
            <strong>{user.email ?? "계정 정보 없음"}</strong>
          </div>
          <div>
            <span>저장 방식</span>
            <strong>{user.isLocal ? "로컬 미리보기" : "클라우드"}</strong>
          </div>
        </div>
        <a className="ghost-button full-width policy-link" href="/privacy">
          개인정보처리방침
        </a>
        <a className="ghost-button full-width policy-link" href="/support">
          고객지원
        </a>
        <button className="ghost-button full-width" type="button" onClick={onSignOut}>
          로그아웃
        </button>
        <button
          className="danger-button full-width"
          type="button"
          onClick={() => setIsDeleteConfirmOpen(true)}
        >
          회원 탈퇴
        </button>
      </section>
      <RecordExport baby={baby} user={user} key={`${user.id}:${baby.id}`} />
      <section className="panel profile-app-info-panel" aria-label="앱 정보">
        <div className="section-heading compact-heading">
          <div>
            <h2>앱 정보</h2>
          </div>
        </div>
        <div className="profile-list">
          <div>
            <span>버전</span>
            <strong>{isCheckingAppVersion ? "확인 중" : installedAppVersion ?? "확인 불가"}</strong>
          </div>
        </div>
      </section>
      {isDeleteConfirmOpen ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setIsDeleteConfirmOpen(false)}>
          <section
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="회원 탈퇴 확인"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">계정 삭제</p>
                <h2>회원 탈퇴</h2>
              </div>
              <button
                className="ghost-button compact-button"
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
              >
                닫기
              </button>
            </div>
            <div className="delete-account-copy">
              <p>
                탈퇴하면 계정 정보와 직접 등록한 아기 프로필, 돌봄 기록이 삭제됩니다. 삭제된 데이터는
                되돌릴 수 없습니다.
              </p>
              <p>계속하려면 아래 입력칸에 <strong>탈퇴</strong>를 입력하세요.</p>
            </div>
            <label className="field">
              <span>확인 문구</span>
              <input
                value={deleteConfirmText}
                onChange={(event) => setDeleteConfirmText(event.target.value)}
                placeholder="탈퇴"
              />
            </label>
            <button
              className="danger-button full-width"
              disabled={deleteConfirmText !== "탈퇴" || isDeletingAccount}
              type="button"
              onClick={() => void handleDeleteAccount()}
            >
              {isDeletingAccount ? "처리 중..." : "영구 삭제하고 탈퇴"}
            </button>
          </section>
        </div>
      ) : null}
      {isPickerOpen ? (
        <div className="modal-backdrop baby-picker-modal-backdrop" role="presentation" onClick={() => setIsPickerOpen(false)}>
          <section
            className="modal-panel baby-picker-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="아기 변경"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">아기 변경</p>
                <h2>아이 목록</h2>
              </div>
              <button className="ghost-button compact-button" type="button" onClick={() => setIsPickerOpen(false)}>
                닫기
              </button>
            </div>
            <div className="baby-picker-list">
              {babies.map((item) => (
                <button
                  className={item.id === baby.id ? "active" : ""}
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelectBaby(item.id)}
                >
                  <span>{item.name}</span>
                  <strong>{item.inviteCode}</strong>
                </button>
              ))}
            </div>
            <button
              className="primary-button full-width"
              type="button"
              onClick={() => setAddMode(addMode === "closed" ? "create" : "closed")}
            >
              아기 추가
            </button>
            {addMode !== "closed" ? (
              <div className="modal-add-panel">
                <div className="auth-switch" role="tablist" aria-label="아기 추가 방식">
                  <button
                    className={addMode === "create" ? "active" : ""}
                    type="button"
                    onClick={() => setAddMode("create")}
                  >
                    직접 등록
                  </button>
                  <button
                    className={addMode === "join" ? "active" : ""}
                    type="button"
                    onClick={() => setAddMode("join")}
                  >
                    코드 입력
                  </button>
                </div>
                {addMode === "create" ? (
                  <form className="entry-form" onSubmit={handleCreate}>
                    <label className="field">
                      <span>아기 이름</span>
                      <input
                        required
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="예: 사랑이"
                      />
                    </label>
                    <label className="field">
                      <span>생일</span>
                      <input
                        required
                        type="date"
                        value={birthDate}
                        onChange={(event) => setBirthDate(event.target.value)}
                      />
                    </label>
                    <div className="field">
                      <span>성별</span>
                      <div className="gender-switch" role="radiogroup" aria-label="아기 성별">
                        {genderOptions.map((option) => (
                          <button
                            className={`gender-${option.value}${gender === option.value ? " active" : ""}`}
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={gender === option.value}
                            onClick={() => setGender(option.value)}
                          >
                            <img alt="" aria-hidden="true" src={option.icon} />
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      className="primary-button"
                      disabled={isSubmitting || !name.trim()}
                      type="submit"
                    >
                      {isSubmitting ? "저장 중..." : "아기 추가"}
                    </button>
                  </form>
                ) : (
                  <form className="entry-form" onSubmit={handleJoin}>
                    <label className="field">
                      <span>아기 코드</span>
                      <input
                        required
                        maxLength={8}
                        value={inviteCode}
                        onChange={(event) => handleInviteCodeChange(event.target.value)}
                        placeholder="8자리 초대 코드"
                      />
                    </label>
                    <button
                      className="primary-button"
                      disabled={isSubmitting || inviteCode.length !== 8}
                      type="submit"
                    >
                      {isSubmitting ? "등록 중..." : "코드 등록"}
                    </button>
                  </form>
                )}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}
