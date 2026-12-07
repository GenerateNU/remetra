import { StyleSheet } from 'react-native';

export const colors = {
  textPrimary: '#3B2A24',
  textSecondary: '#6E5A50',
  textTertiary: '#7A7068',
  borderSubtle: '#F4F0EC',
  borderDefault: '#E8E2DC',
  muted: '#F4F0EC',
  white: '#FFFFFF',
  glass: 'rgba(255,255,255,0.7)',
  glassStroke: 'rgba(255,255,255,0.75)',
  buttonPrimary: 'rgba(26,20,17,0.94)',
  triggerText: '#78350F',
  triggerBackground: '#FFFBEB',
  triggerBorder: '#FDE68A',
};

export const shadow = {
  shadowColor: '#63311F',
  shadowOpacity: 0.06,
  shadowRadius: 4,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
};

export const type = StyleSheet.create({
  overline: {
    fontFamily: 'Figtree_600SemiBold',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.96,
    textTransform: 'uppercase',
    color: colors.textTertiary,
  },
  titleLarge: { fontFamily: 'Prata_400Regular', fontSize: 32, lineHeight: 40, color: colors.textPrimary },
  titleMedium: { fontFamily: 'Prata_400Regular', fontSize: 24, lineHeight: 32, color: colors.textPrimary },
  titleSmall: { fontFamily: 'Prata_400Regular', fontSize: 20, lineHeight: 28, color: colors.textPrimary },
  bodyLarge: { fontFamily: 'Figtree_400Regular', fontSize: 16, lineHeight: 24, color: colors.textPrimary },
  body: { fontFamily: 'Figtree_400Regular', fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  bodyBold: { fontFamily: 'Figtree_600SemiBold', fontSize: 14, lineHeight: 20, color: colors.textPrimary },
  bodySmall: { fontFamily: 'Figtree_400Regular', fontSize: 12, lineHeight: 16, color: colors.textTertiary },
  label: { fontFamily: 'Figtree_600SemiBold', fontSize: 14, lineHeight: 20, letterSpacing: 0.14, color: colors.textPrimary },
  button: { fontFamily: 'Figtree_600SemiBold', fontSize: 16, lineHeight: 20, letterSpacing: 0.16, color: colors.white },
});

// Shared layout pieces for the Cookbook screens
export const ui = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  primaryButton: {
    height: 54,
    borderRadius: 9999,
    backgroundColor: colors.buttonPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallButton: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 16,
    paddingBottom: 34,
    paddingHorizontal: 24,
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: colors.borderSubtle,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 9999,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  backButton: {
    padding: 8,
    borderRadius: 9999,
    borderWidth: 0.5,
    borderColor: colors.glassStroke,
    backgroundColor: colors.glass,
    ...shadow,
  },
});