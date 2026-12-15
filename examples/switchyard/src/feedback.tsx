import {
  createToaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProgress,
  ToastRegion,
  ToastTitle,
} from '@ui-sdk/react/toast';
import {
  Check,
  CircleAlert,
  GitCompareArrows,
  LoaderCircle,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';

const notices = createToaster();

// One evolving status: a fast sequence of actions should never queue
// obsolete confirmations or leave an Undo bound to a previous history.
export function notify(
  title: string,
  {
    type = 'success',
    detail,
    undo,
  }: {
    type?: 'success' | 'info' | 'error' | 'loading';
    detail?: string;
    undo?: () => void;
  } = {}
) {
  notices(title, {
    id: 'activity',
    description: detail,
    type,
    duration:
      type === 'loading'
        ? Infinity
        : undo || type === 'error'
          ? 6500
          : type === 'info'
            ? 4200
            : 3300,
    action: undo ? { label: 'Undo', onAction: undo } : undefined,
  });
}

export function clearFeedback() {
  notices.dismiss();
}

export async function copyText(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value);
    notify(`${what} copied`, {
      detail: what === 'Commit ID' ? value : undefined,
    });
    return true;
  } catch {
    notify('Couldn’t copy to clipboard', {
      type: 'error',
      detail: 'Check clipboard access in your browser.',
    });
    return false;
  }
}

export function Feedback() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const screen = matchMedia('(max-width: 1199px)');
    const update = () => setNarrow(screen.matches);
    update();
    screen.addEventListener('change', update);
    return () => {
      screen.removeEventListener('change', update);
      clearFeedback();
    };
  }, []);
  return (
    <ToastRegion
      toaster={notices}
      side={narrow ? 'bottom' : 'top'}
      align='center'
      maxVisible={1}
      className='notices'
      aria-label='Activity'
    >
      {item => (
        <Toast className='notice'>
          <span key={item.version} className='notice-icon' aria-hidden='true'>
            {item.type === 'loading' ? (
              <LoaderCircle className='working' />
            ) : item.type === 'error' ? (
              <CircleAlert />
            ) : item.type === 'info' ? (
              <GitCompareArrows />
            ) : (
              <Check />
            )}
          </span>
          <div className='notice-text'>
            <ToastTitle />
            <ToastDescription />
          </div>
          {item.action && <ToastAction aria-label='Undo last sandbox change' />}
          <ToastProgress />
          <ToastClose className='icon' aria-label='Dismiss notification'>
            <X />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}
