import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import GroupSaverLogo from '../../components/common/GroupSaverLogo';

interface AnimatedSplashScreenProps {
  isAuthReady: boolean;
  onFinish: () => void;
}

const AnimatedSplashScreen: React.FC<AnimatedSplashScreenProps> = ({
  isAuthReady,
  onFinish,
}) => {
  const logoScale = useRef(new Animated.Value(0.65)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const glowScale = useRef(new Animated.Value(0.85)).current;
  const glowOpacity = useRef(new Animated.Value(0.2)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(18)).current;
  const progressScaleX = useRef(new Animated.Value(0.05)).current;
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const containerScale = useRef(new Animated.Value(1)).current;

  const minTimeElapsedRef = useRef(false);
  const authReadyRef = useRef(isAuthReady);
  const hasExitedRef = useRef(false);

  const triggerExitTransition = () => {
    if (hasExitedRef.current) return;
    hasExitedRef.current = true;

    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(containerScale, {
        toValue: 1.08,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onFinish();
    });
  };

  useEffect(() => {
    authReadyRef.current = isAuthReady;
    if (isAuthReady && minTimeElapsedRef.current) {
      triggerExitTransition();
    }
  }, [isAuthReady]);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 6,
        tension: 65,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(250),
        Animated.parallel([
          Animated.timing(textOpacity, {
            toValue: 1,
            duration: 550,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(textTranslateY, {
            toValue: 0,
            duration: 550,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.timing(progressScaleX, {
        toValue: 1,
        duration: 1900,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(glowScale, {
            toValue: 1.18,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glowOpacity, {
            toValue: 0.48,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(glowScale, {
            toValue: 0.9,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glowOpacity, {
            toValue: 0.2,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ])
    );
    pulseLoop.start();

    const timer = setTimeout(() => {
      minTimeElapsedRef.current = true;
      if (authReadyRef.current) {
        triggerExitTransition();
      }
    }, 2200);

    return () => {
      clearTimeout(timer);
      pulseLoop.stop();
    };
  }, []);

  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: containerOpacity,
        transform: [{ scale: containerScale }],
        backgroundColor: '#0F172A',
      }}
    >
      <SafeAreaView className="flex-1 items-center justify-between px-8 py-12 bg-slate-900">
        {/* Subtle Ambient Emerald Background Layers */}
        <View
          className="absolute -top-24 -right-24 w-80 h-80 rounded-full"
          style={{ backgroundColor: 'rgba(5, 150, 105, 0.18)' }}
        />
        <View
          className="absolute -bottom-28 -left-24 w-96 h-96 rounded-full"
          style={{ backgroundColor: 'rgba(245, 158, 11, 0.10)' }}
        />

        <View className="h-6" />

        <View className="items-center justify-center">
          <View className="items-center justify-center">
            <Animated.View
              style={{
                position: 'absolute',
                width: 152,
                height: 152,
                borderRadius: 76,
                backgroundColor: '#059669',
                opacity: glowOpacity,
                transform: [{ scale: glowScale }],
              }}
            />
            <Animated.View
              style={{
                opacity: logoOpacity,
                transform: [{ scale: logoScale }],
              }}
            >
              <GroupSaverLogo size={112} variant="icon" theme="dark" />
            </Animated.View>
          </View>

          <Animated.View
            style={{
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            }}
            className="items-center mt-6"
          >
            <View className="flex-row items-baseline">
              <Text className="text-4xl font-extrabold text-white tracking-tight">Group </Text>
              <Text className="text-4xl font-extrabold text-emerald-400 tracking-tight">
                Saver
              </Text>
            </View>
            <Text className="text-sm font-semibold text-amber-400 tracking-widest uppercase mt-2">
              Save Together, Grow Smarter
            </Text>
          </Animated.View>
        </View>

        <View className="w-full max-w-[240px] items-center">
          <View className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <Animated.View
              style={{
                width: '100%',
                height: '100%',
                backgroundColor: '#10B981',
                transformOrigin: 'left',
                transform: [{ scaleX: progressScaleX }],
              }}
            />
          </View>
          <Text className="text-xs text-slate-400 mt-3 font-medium">
            নিরাপদ সঞ্চয় ও হিসাব লোড হচ্ছে...
          </Text>
        </View>
      </SafeAreaView>
    </Animated.View>
  );
};

export default AnimatedSplashScreen;
