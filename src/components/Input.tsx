import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
    Platform,
    StyleProp,
    StyleSheet,
    Text,
    TextInput,
    TextInputProps,
    TouchableOpacity,
    View,
    ViewStyle
} from 'react-native';
import { useTheme } from '../hooks/use-theme';
import { sanitizeByKeyboardType, sanitizeDecimal, sanitizeDigits, sanitizePhone } from '../utils/inputSanitizers';
import { validateCustomerPhone } from '../utils/phoneUtils';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  secureTextEntry?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputModeFilter?: 'decimal' | 'digits' | 'phone' | 'text';
}

export function Input({ 
  label, 
  error, 
  secureTextEntry = false, 
  style, 
  containerStyle,
  inputModeFilter,
  onBlur, 
  onFocus, 
  onChangeText,
  ...rest 
}: InputProps) {
  const theme = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const handleFocus = (e: any) => {
    setIsFocused(true);
    if (onFocus) onFocus(e);
  };

  const handleBlur = (e: any) => {
    setIsFocused(false);
    if (onBlur) onBlur(e);
  };

  const handleChangeText = (text: string) => {
    if (!onChangeText) return;
    const cleaned =
      inputModeFilter === 'decimal'
        ? sanitizeDecimal(text)
        : inputModeFilter === 'digits'
          ? sanitizeDigits(text)
          : inputModeFilter === 'phone'
            ? sanitizePhone(text)
            : inputModeFilter === 'text'
              ? text
              : sanitizeByKeyboardType(text, rest.keyboardType);
    onChangeText(cleaned);
  };

  const showPasswordToggle = secureTextEntry;
  const isSecure = secureTextEntry && !isPasswordVisible;

  const isPhoneInput = inputModeFilter === 'phone' || rest.keyboardType === 'phone-pad';
  const rawVal = rest.value !== undefined && rest.value !== null ? String(rest.value).trim() : '';
  const autoPhoneError =
    !error && isPhoneInput && !isFocused && rawVal.length > 0
      ? validateCustomerPhone(rawVal, '+92').error
      : undefined;
  const effectiveError = error || autoPhoneError;

  const isDark = theme.cardShadow === '#0F0E0D';
  const shadowDark = theme.cardShadow;
  const shadowLight = isDark ? '#23201E' : '#FFFFFF';

  const getWebShadow = () => {
    if (effectiveError) return `0 0 0 3px ${theme.danger}30`;
    if (isFocused) return `0 0 0 3px ${theme.primary}30`;
    return 'none';
  };

  return (
    <View style={[styles.container, containerStyle]}>
      {label && (
        <Text 
          style={[
            styles.label, 
            { 
              color: effectiveError 
                ? theme.danger 
                : isFocused 
                  ? theme.primary 
                  : theme.textSecondary 
            }
          ]}
        >
          {label}
        </Text>
      )}
      <View 
        style={[
          styles.inputContainer,
          { 
            backgroundColor: theme.background,
            borderColor: effectiveError 
              ? theme.danger 
              : isFocused 
                ? theme.primary 
                : theme.border,
            borderWidth: 1,
            borderRadius: 8,
          },
          Platform.select({
            web: {
              boxShadow: getWebShadow(),
              transition: 'all 0.15s ease',
            } as any,
            default: {}
          })
        ]}
      >
        <TextInput
          style={[
            styles.input,
            { color: theme.text },
            style
          ]}
          placeholderTextColor={theme.textSecondary + '75'}
          secureTextEntry={isSecure}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onChangeText={handleChangeText}
          {...rest}
        />
        {showPasswordToggle && (
          <TouchableOpacity 
            onPress={() => setIsPasswordVisible(!isPasswordVisible)}
            style={styles.iconContainer}
            activeOpacity={0.7}
          >
            <Ionicons 
              name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'} 
              size={20} 
              color={isFocused ? theme.primary : theme.textSecondary} 
            />
          </TouchableOpacity>
        )}
      </View>
      {effectiveError && (
        <Text style={[styles.error, { color: theme.danger }]}>
          {effectiveError}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
    width: '100%',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    marginLeft: 6,
    letterSpacing: 0.2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
    height: '100%',
    ...Platform.select({
      web: {
        outlineStyle: 'none',
      } as any,
      default: {}
    })
  },
  iconContainer: {
    padding: 4,
  },
  error: {
    fontSize: 12,
    marginTop: 5,
    marginLeft: 6,
    fontWeight: '600',
  },
});
