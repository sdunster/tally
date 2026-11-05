import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { confirm, showError } from '@/tasks/confirm';
import { useMapContext } from '@/map/MapContext';
import type { MapLayer } from '@/map/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function LayerRow({ layer, c, last }: { layer: MapLayer; c: Palette; last: boolean }) {
  const { api, changed } = useMapContext();
  const [name, setName] = useState(layer.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === layer.name) {
      setName(layer.name);
      return;
    }
    try {
      await api.renameMapLayer(layer.id, trimmed);
      changed();
    } catch (e) {
      setName(layer.name);
      showError('Couldn’t rename the layer', e);
    }
  };

  const remove = () =>
    confirm(
      `Delete the “${layer.name}” layer?`,
      'Its pins aren’t deleted: they stay on the unit’s map.',
      'Delete',
      async () => {
        try {
          await api.deleteMapLayer(layer.id);
          changed();
        } catch (e) {
          showError('Couldn’t delete the layer', e);
        }
      },
      true,
    );

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: c.surface },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
      ]}
    >
      <TextInput
        value={name}
        onChangeText={setName}
        onSubmitEditing={rename}
        onBlur={rename}
        returnKeyType="done"
        maxLength={100}
        accessibilityLabel={`Rename ${layer.name}`}
        style={[styles.input, { color: c.text }]}
      />
      <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Delete ${layer.name}`} hitSlop={8}>
        <Ionicons name="trash-outline" size={20} color={c.danger} />
      </Pressable>
    </View>
  );
}

// Add, rename and delete the selected unit's map layers.
export default function MapLayers() {
  const c = usePalette();
  const { api, location, layers, changed } = useMapContext();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);

  const add = async () => {
    if (!location || !name.trim() || adding) return;
    setAdding(true);
    try {
      await api.createMapLayer(location.id, name.trim());
      setName('');
      changed();
    } catch (e) {
      showError('Couldn’t add the layer', e);
    } finally {
      setAdding(false);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      data={layers}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen options={{ title: location ? `${location.name} layers` : 'Layers' }} />
          <View style={[styles.row, styles.single, { backgroundColor: c.surface }]}>
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={add}
              placeholder="New layer, e.g. Hazards"
              placeholderTextColor={c.textMuted}
              returnKeyType="done"
              maxLength={100}
              accessibilityLabel="New layer name"
              style={[styles.input, { color: c.text }]}
            />
            <Pressable
              onPress={add}
              disabled={!name.trim() || adding}
              accessibilityRole="button"
              accessibilityLabel="Add layer"
              hitSlop={8}
            >
              <Ionicons name="add-circle" size={26} color={name.trim() ? c.accent : c.textMuted} />
            </Pressable>
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Layers group a unit’s pins, for example hazards or resources. Every pin also shows under All pins.
          </Text>
        </View>
      }
      ListEmptyComponent={<Text style={[styles.hint, { color: c.textMuted }]}>No layers yet.</Text>}
      renderItem={({ item, index }) => <LayerRow layer={item} c={c} last={index === layers.length - 1} />}
      CellRendererComponent={({ children, index, style, ...props }) => (
        <View
          {...props}
          style={[
            style,
            index === 0 && styles.firstItem,
            index === layers.length - 1 && styles.lastItem,
            { overflow: 'hidden' },
          ]}
        >
          {children}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  header: { gap: 6, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 48 },
  single: { borderRadius: 12 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  hint: { fontSize: 13, marginHorizontal: 12 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
});
