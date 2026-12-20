import { memo, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createCustomToppingId, MAX_TOPPING_NAME_LENGTH, MAX_TOPPINGS, mealToppings, getTopping, getToppingIconPath, getToppingLabel } from "../features/meals/toppings";

interface MealToppingChipsProps {
  ids: readonly string[];
  maxVisible?: number;
  onRemove?: (id: string) => void;
  singleLine?: boolean;
}

export function MealToppingChips({ ids, maxVisible, onRemove, singleLine = false }: MealToppingChipsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chipMeasureRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const moreMeasureRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const [visibleCount, setVisibleCount] = useState(maxVisible ? Math.min(maxVisible, ids.length) : ids.length);

  useLayoutEffect(() => {
    if (!singleLine || !containerRef.current) return;

    const container = containerRef.current;
    const fitItems = () => {
      const width = container.getBoundingClientRect().width;
      if (!width) return;

      const maxCount = maxVisible ? Math.min(maxVisible, ids.length) : ids.length;
      const gap = parseFloat(getComputedStyle(container).columnGap) || 0;
      for (let count = maxCount; count >= 0; count -= 1) {
        const hiddenCount = ids.length - count;
        const chipWidth = chipMeasureRefs.current
          .slice(0, count)
          .reduce((total, item) => total + (item?.getBoundingClientRect().width ?? 0), 0);
        const moreWidth = hiddenCount > 0 ? moreMeasureRefs.current[hiddenCount]?.getBoundingClientRect().width ?? 0 : 0;
        const gapCount = Math.max(0, count - 1) + (hiddenCount > 0 && count > 0 ? 1 : 0);
        if (chipWidth + moreWidth + gap * gapCount <= width - 1) {
          setVisibleCount(count);
          return;
        }
      }
      setVisibleCount(0);
    };

    fitItems();
    const observer = new ResizeObserver(fitItems);
    observer.observe(container);
    return () => observer.disconnect();
  }, [ids, maxVisible, singleLine]);

export function MealToppingChips({ ids, maxVisible, onRemove, singleLine = false }: MealToppingChipsProps) {
  if (!ids.length) return null;
  const visibleIds = ids.slice(0, maxVisible);
  const hiddenCount = ids.length - visibleIds.length;

  return (
    <div className={`meal-topping-chips${singleLine ? " meal-topping-chips-single-line" : ""}`} aria-label="토핑 조합">
      {visibleIds.map((id) => {
        const { label, content } = getToppingContent(id);
        return onRemove ? (
          <button type="button" key={id} onClick={() => onRemove(id)} aria-label={`${label} 선택 해제`}>{content}<span aria-hidden="true">×</span></button>
        ) : <span className="meal-topping-chip" key={id}>{content}</span>;
      })}
      {hiddenCount > 0 ? (
        <span className="meal-topping-chip meal-topping-more">+{hiddenCount}개</span>
      ) : null}
    </div>
  );
}

interface PickerProps {
  editing: boolean;
  selectedToppings: string[];
  setSelectedToppings: Dispatch<SetStateAction<string[]>>;
  customToppingName: string;
  setCustomToppingName: (value: string) => void;
  previousToppings: string[];
}

export const MealToppingPicker = memo(function MealToppingPicker({
  editing, selectedToppings, setSelectedToppings,
  customToppingName, setCustomToppingName, previousToppings,
}: PickerProps) {
  const [isToppingCatalogExpanded, setIsToppingCatalogExpanded] = useState(true);
  const [isCustomToppingOpen, setIsCustomToppingOpen] = useState(false);
  const [customToppingError, setCustomToppingError] = useState("");
  const customToppingRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isCustomToppingOpen) customToppingRef.current?.focus();
  }, [isCustomToppingOpen]);
  function addCustomTopping() {
    try {
      const id = createCustomToppingId(customToppingName);
      if (selectedToppings.includes(id)) {
        setCustomToppingError("이미 선택한 재료예요");
        return;
      }
      if (selectedToppings.length >= MAX_TOPPINGS) {
        setCustomToppingError(`토핑은 최대 ${MAX_TOPPINGS}개까지 선택할 수 있어요`);
        return;
      }
      setSelectedToppings((current) => [...current, id]);
      setCustomToppingName("");
      setCustomToppingError("");
      setIsCustomToppingOpen(false);
    } catch (error) {
      setCustomToppingError(error instanceof Error ? error.message : "재료 이름을 확인해 주세요");
    }
  }
  function toggleTopping(id: string) {
    if (!selectedToppings.includes(id) && selectedToppings.length >= MAX_TOPPINGS) {
      setCustomToppingError(`토핑은 최대 ${MAX_TOPPINGS}개까지 선택할 수 있어요`);
      return;
    }
    setCustomToppingError("");
    setSelectedToppings((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  return (
    <section className="meal-topping-picker" aria-label="이유식 토핑 선택">
      <div className="meal-picker-heading"><strong>어떤 토핑을 먹었나요?</strong><span>여러 개 선택</span></div>
      {!editing && !selectedToppings.length && !customToppingName && previousToppings.length > 0 && previousToppings.length <= MAX_TOPPINGS ? (
        <button className="meal-catalog-toggle" type="button" onClick={() => {
          setSelectedToppings(previousToppings);
          setCustomToppingError("");
        }}>직전 재료 불러오기 · {previousToppings.length}개</button>
      ) : null}
      <p className="meal-picker-help">목록에 없는 재료는 직접 추가할 수 있어요.</p>
      <button
        type="button"
        className="meal-catalog-toggle meal-catalog-disclosure"
        aria-expanded={isToppingCatalogExpanded}
        aria-controls="meal-topping-catalog"
        onClick={() => setIsToppingCatalogExpanded((value) => !value)}
      >
        {isToppingCatalogExpanded
          ? "재료 선택 접기"
          : `재료 선택하기${selectedToppings.length ? ` · ${selectedToppings.length}개 선택` : ""}`}
      </button>
      <div id="meal-topping-catalog" hidden={!isToppingCatalogExpanded}>
        {isToppingCatalogExpanded ? (
          <div className="meal-topping-grid">
            {mealToppings.map((item) => (
              <button type="button" key={item.id} className={selectedToppings.includes(item.id) ? "selected" : ""}
                aria-pressed={selectedToppings.includes(item.id)} onClick={() => toggleTopping(item.id)}>
                <img src={getToppingIconPath(item)} alt="" />
                <span>{item.label}</span>
                {selectedToppings.includes(item.id) ? <span className="topping-check" aria-hidden="true">✓</span> : null}
              </button>
            ))}
            <button type="button" className="meal-custom-add" aria-expanded={isCustomToppingOpen} aria-controls="custom-topping-editor"
              onClick={() => setIsCustomToppingOpen(true)}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <span>직접 추가</span>
            </button>
          </div>
        ) : null}
      </div>
      <div id="custom-topping-editor" hidden={!isCustomToppingOpen || !isToppingCatalogExpanded}>
        {isCustomToppingOpen && isToppingCatalogExpanded ? (
          <div className="meal-custom-editor">
            <label htmlFor="custom-topping-name">재료 이름</label>
            <div className="meal-custom-input-row">
              <input id="custom-topping-name" ref={customToppingRef} value={customToppingName} maxLength={MAX_TOPPING_NAME_LENGTH}
                placeholder="예: 연근, 가지" aria-describedby={customToppingError ? "custom-topping-error" : undefined}
                onChange={(event) => { setCustomToppingName(event.target.value); setCustomToppingError(""); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addCustomTopping(); }
                }} />
              <button type="button" onClick={addCustomTopping}>추가</button>
              <button type="button" className="meal-custom-cancel" onClick={() => { setIsCustomToppingOpen(false); setCustomToppingName(""); setCustomToppingError(""); }}>취소</button>
            </div>
            <small>재료를 하나씩 추가해주세요. 아이콘 대신 이름으로 표시돼요.</small>
          </div>
        ) : null}
      </div>
      {customToppingError ? <p id="custom-topping-error" className="meal-custom-error" role="alert">{customToppingError}</p> : null}
      <div className="meal-selection-summary">
        <strong>선택한 조합 · {selectedToppings.length}개</strong>
        {selectedToppings.length ? <MealToppingChips ids={selectedToppings} onRemove={toggleTopping} /> : <p>오늘 먹은 재료를 눌러 조합해주세요.</p>}
      </div>
    </section>
  );
});
