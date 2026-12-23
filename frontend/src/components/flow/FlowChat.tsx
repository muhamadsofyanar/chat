// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from '@mui/material/styles';
import BackIcon from '@mui/icons-material/ArrowBackRounded';
import CallIcon from '@mui/icons-material/CallOutlined';
import VideoIcon from '@mui/icons-material/VideocamOutlined';
import MoreIcon from '@mui/icons-material/MoreVertRounded';
import DoneIcon from '@mui/icons-material/DoneAllRounded';
import ReplyIcon from '@mui/icons-material/ReplyRounded';
import SmileIcon from '@mui/icons-material/SentimentSatisfiedAltOutlined';
import AttachIcon from '@mui/icons-material/AttachFileRounded';
import CameraIcon from '@mui/icons-material/PhotoCameraOutlined';
import MicIcon from '@mui/icons-material/MicRounded';
import WhatsAppText from '../inbox/WhatsAppText';
import type { FlowBubble } from './flowPreview';
import styles from './FlowChat.module.css';

interface Props {
  name: string;
  messages: FlowBubble[];
  onPick: (label: string, id: string) => void;
  busy?: boolean;
  composer?: ReactNode;
  onTry?: () => void;
  scrollToAnswer?: boolean;
}

function Photo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className={styles.photoError}>Gambar tidak dapat dimuat.</span>
    : <img className={styles.photo} src={src} alt="Gambar balasan" onError={() => setFailed(true)} />;
}

function Body({ message, pick }: { message: FlowBubble; pick?: Props['onPick'] }) {
  const { text, numbered } = message;
  if (!numbered?.length || !pick) return <WhatsAppText text={text} />;
  // Preserve the plain numbered list in the customer's bubble. Selecting a
  // line here is only an editor shortcut, never a WhatsApp quick reply.
  const lines = numbered.map(item => item.line).join('\n');
  const start = text.lastIndexOf(lines);
  return <>
    <WhatsAppText text={text.slice(0, start)} />
    {numbered.map(({ line, index }, i) => <span key={index}>{i > 0 && '\n'}<button type="button" className={styles.line}
      onClick={() => pick(line, String(index))}><WhatsAppText text={line} /></button></span>)}
    <WhatsAppText text={text.slice(start + lines.length)} />
  </>;
}

export default function FlowChat({ name, messages, onPick, busy, composer, onTry, scrollToAnswer }: Props) {
  const dark = useTheme().palette.mode === 'dark';
  const [time] = useState(() => new Date().toTimeString().slice(0, 5));
  const log = useRef<HTMLDivElement>(null);
  const testing = !!composer;
  const menuIndex = messages.findIndex(message => !message.customer);
  const follow = !!scrollToAnswer || testing;
  const last = messages.at(-1);
  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    if (!follow) { element.scrollTop = 0; return; }
    const bottom = () => { element.scrollTop = element.scrollHeight; };
    bottom();
    // The natural height of an uploaded photo is known only after it loads.
    const observer = new ResizeObserver(bottom);
    observer.observe(element.firstElementChild!);
    return () => observer.disconnect();
  }, [follow, messages.length, last?.text, last?.image_url, last?.buttons?.length]);

  return <div className={styles.chat} data-mode={dark ? 'dark' : 'light'}>
    <div className={styles.header} aria-hidden="true">
      <BackIcon /><span className={styles.avatar}>{Array.from(name)[0]?.toUpperCase()}</span>
      <span className={styles.name}>{name}</span><VideoIcon /><CallIcon /><MoreIcon />
    </div>
    <div className={styles.log} ref={log} role={testing ? 'log' : 'region'}
      aria-label={testing ? 'Percakapan simulasi alur' : 'Tampilan WhatsApp pelanggan'} aria-live={testing ? 'polite' : 'off'} tabIndex={0}>
      <div className={styles.stream}>
        <span className={styles.day}>Hari ini</span>
        {messages.map((message, index) => {
          const customer = message.customer;
          const choices = !!message.buttons?.length;
          const available = testing ? index === messages.length - 1 && !busy : index === menuIndex;
          const tail = !index || !!customer !== !!messages[index - 1].customer;
          return <div key={index} className={styles.bubble} data-side={customer ? 'out' : 'in'} data-tail={tail} data-choices={choices}>
            {message.image_url && <Photo key={message.image_url} src={message.image_url} />}
            <div className={styles.body} data-image-only={!!message.image_url && !message.text}>
              <Body message={message} pick={available ? onPick : undefined} />
              {choices && <span className={styles.note}>Pilih salah satu</span>}
              <span className={styles.time} aria-hidden="true">{time}{customer && <DoneIcon />}</span>
            </div>
            {message.buttons?.map(button => (
              <button type="button" className={styles.reply} key={button.id} disabled={!available}
                onClick={() => onPick(button.label, button.id)}>
                <ReplyIcon />{button.label}
              </button>
            ))}
          </div>;
        })}
      </div>
    </div>
    {composer || <button type="button" className={styles.placeholder} aria-label="Coba ketik pesan sebagai pelanggan" disabled={busy} onClick={onTry}>
      <span><SmileIcon />Pesan<AttachIcon /><CameraIcon /></span><i><MicIcon /></i>
    </button>}
  </div>;
}
