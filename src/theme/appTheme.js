import { createTheme } from '@mui/material/styles';

// Keep Material UI aligned with Burrito's existing visual tokens. The legacy
// stylesheet remains responsible for the app layout; this theme owns MUI
// components only and makes the two systems feel like one design language.
export const appTheme = createTheme({
  direction: 'rtl',
  palette: {
    mode: 'light',
    primary: {
      main: '#176753',
      dark: '#105140',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#756682',
    },
    success: {
      main: '#176753',
    },
    warning: {
      main: '#87643b',
    },
    error: {
      main: '#a64f46',
    },
    info: {
      main: '#547687',
    },
    background: {
      default: '#eff5f6',
      paper: '#ffffff',
    },
    text: {
      primary: '#18352f',
      secondary: '#506461',
    },
    divider: '#d0deda',
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: "'Heebo', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Arial, sans-serif",
    button: {
      fontWeight: 600,
      textTransform: 'none',
    },
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: {
          borderRadius: 'var(--radius-sm)',
          minHeight: 42,
        },
        sizeSmall: {
          minHeight: 34,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 42,
          fontWeight: 600,
          textTransform: 'none',
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          minHeight: 42,
        },
        indicator: {
          display: 'none',
        },
      },
    },
  },
});
