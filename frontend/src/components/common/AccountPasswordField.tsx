// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { IconButton, InputAdornment, TextField } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  current?: boolean;
  required?: boolean;
  disabled: boolean;
  error?: string;
  hint?: string;
  autoFocus?: boolean;
}

export default function AccountPasswordField({ label, value, onChange, disabled, required, current, error, hint, autoFocus }: Props) {
  const [visible, setVisible] = useState(false);
  return <TextField label={label} fullWidth required={required} disabled={disabled} autoFocus={autoFocus}
    name={current ? 'current-password' : 'new-password'} autoComplete={current ? 'current-password' : 'new-password'}
    type={visible ? 'text' : 'password'} value={value} onChange={event => onChange(event.target.value)}
    helperText={error || hint} error={!!error}
    slotProps={{ input: { endAdornment: <InputAdornment position="end">
      <IconButton type="button" edge="end" disabled={disabled}
        aria-label={(visible ? 'Sembunyikan ' : 'Tampilkan ') + label.toLowerCase()}
        onMouseDown={event => event.preventDefault()} onClick={() => setVisible(v => !v)}>
        {visible ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
      </IconButton>
    </InputAdornment> } }} />;
}
