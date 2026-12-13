import React from 'react';
import { Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

interface GroupSaverLogoProps {
  size?: number;
  variant?: 'full' | 'icon';
  theme?: 'light' | 'dark';
  showTagline?: boolean;
}

const GroupSaverLogo: React.FC<GroupSaverLogoProps> = ({
  size = 76,
  variant = 'full',
  theme = 'light',
  showTagline = true,
}) => {
  const titleColor = theme === 'dark' ? 'text-white' : 'text-slate-900';
  const accentColor = theme === 'dark' ? 'text-emerald-400' : 'text-emerald-600';
  const taglineColor = theme === 'dark' ? 'text-slate-300' : 'text-slate-500';

  return (
    <View className="items-center justify-center">
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Defs>
          <LinearGradient id="shieldBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#0F172A" />
            <Stop offset="55%" stopColor="#064E3B" />
            <Stop offset="100%" stopColor="#059669" />
          </LinearGradient>
          <LinearGradient id="shieldBorder" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#34D399" />
            <Stop offset="50%" stopColor="#059669" />
            <Stop offset="100%" stopColor="#F59E0B" />
          </LinearGradient>
          <LinearGradient id="goldCoin" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FCD34D" />
            <Stop offset="100%" stopColor="#D97706" />
          </LinearGradient>
        </Defs>

        {/* Outer Vault Shield */}
        <Path
          d="M60 8 L104 24 V58 C104 86 84 105 60 113 C36 105 16 86 16 58 V24 Z"
          fill="url(#shieldBg)"
          stroke="url(#shieldBorder)"
          strokeWidth="3.5"
        />

        {/* Inner Vault Ring */}
        <Circle
          cx="60"
          cy="58"
          r="31"
          fill="none"
          stroke="#10B981"
          strokeOpacity="0.35"
          strokeWidth="2"
        />

        {/* Unity Emblem: Two Friends / Members Arc */}
        <G>
          <Circle cx="42" cy="46" r="6" fill="#34D399" />
          <Circle cx="78" cy="46" r="6" fill="#34D399" />
          <Path
            d="M32 64 C32 56 38 53 45 54"
            stroke="#34D399"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M88 64 C88 56 82 53 75 54"
            stroke="#34D399"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
        </G>

        {/* Central Stacked Gold Savings Coins */}
        <G>
          <Rect x="45" y="72" width="30" height="7" rx="3.5" fill="#B45309" />
          <Rect x="45" y="64" width="30" height="7" rx="3.5" fill="#D97706" />
          <Circle cx="60" cy="52" r="14" fill="url(#goldCoin)" stroke="#FEF3C7" strokeWidth="1.5" />
          {/* Stylized Taka / Vault Core Mark */}
          <Path
            d="M55 47 H65 M60 44 V60 M56 54 C56 57.5 64 57.5 64 54"
            stroke="#0F172A"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
        </G>
      </Svg>

      {variant === 'full' && (
        <View className="items-center mt-3">
          <View className="flex-row items-baseline">
            <Text className={`text-3xl font-extrabold tracking-tight ${titleColor}`}>
              Group{' '}
            </Text>
            <Text className={`text-3xl font-extrabold tracking-tight ${accentColor}`}>
              Saver
            </Text>
          </View>
          {showTagline && (
            <Text className={`text-xs font-semibold tracking-wider mt-1 ${taglineColor}`}>
              Save Together, Grow Smarter
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

export default GroupSaverLogo;
