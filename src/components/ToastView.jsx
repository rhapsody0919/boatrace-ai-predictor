import { useState } from "react";
import "./Toast.css";
import ToastViewContent from "./ToastViewContent.jsx";
import { buildContainerStyle, buildToastStyle } from "./ToastViewLogic.js";

/**
 * @param {{message: string, type?: "success"|"error", visible: boolean,
 *   action?: {label: string, onClick: () => void}|null,
 *   onClose?: () => void, onHold?: () => void, onRelease?: () => void, closeLabel?: string, corner?: boolean}} props
 */
export default function Toast({
  message,
  type = "success",
  visible,
  action = null,
  onClose,
  onHold,
  onRelease,
  closeLabel = "Close",
  corner = false,
}) {
  const isError = type === "error";
  // 消える時の動きが終わるまで残す（動きは Toast.css）
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  return (
    <div style={buildContainerStyle(action, corner)}>
      {mounted && (
        <div
          className={visible ? "app-toast" : "app-toast app-toast--leaving"}
          onAnimationEnd={(e) => {
            if (!visible && e.target === e.currentTarget) setMounted(false);
          }}
          role="status"
          aria-live="polite"
          onPointerEnter={action ? onHold : undefined}
          onPointerLeave={action ? onRelease : undefined}
          onFocus={action ? onHold : undefined}
          onBlur={action ? onRelease : undefined}
          style={buildToastStyle(isError, action)}
        >
          <ToastViewContent
            message={message}
            action={action}
            onClose={onClose}
            closeLabel={closeLabel}
          />
        </div>
      )}
    </div>
  );
}
