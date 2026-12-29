import { Ionicons } from '@expo/vector-icons';
import { classifyImage, parseMarkdown, type Block, type InlineNode } from '@tally/core/markdown';
import { Fragment, useMemo, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
// A code block scrolls sideways, so its lines must not wrap, which web wraps by default.
const NO_WRAP = Platform.OS === 'web' ? ({ whiteSpace: 'pre' } as TextStyle) : null;

function open(url: string) {
  Linking.openURL(url).catch((e) => showError('Couldn’t open the link', e));
}

function Inline({ nodes, c }: { nodes: InlineNode[]; c: Palette }): ReactNode {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={i}>{node.text}</Fragment>;
      case 'bold':
        return (
          <Text key={i} style={styles.bold}>
            <Inline nodes={node.children} c={c} />
          </Text>
        );
      case 'italic':
        return (
          <Text key={i} style={styles.italic}>
            <Inline nodes={node.children} c={c} />
          </Text>
        );
      case 'strike':
        return (
          <Text key={i} style={styles.strike}>
            <Inline nodes={node.children} c={c} />
          </Text>
        );
      case 'code':
        return (
          <Text key={i} style={[styles.inlineCode, { backgroundColor: c.surfaceAlt }]}>
            {node.text}
          </Text>
        );
      case 'link':
        return (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => open(node.url)}
            style={[styles.link, { color: c.accent }]}
          >
            <Inline nodes={node.children} c={c} />
          </Text>
        );
    }
  });
}

// A photo this version can't show yet. Photos are stored as `attachment:` images.
function PhotoPlaceholder({ caption, c }: { caption: string; c: Palette }) {
  const title = caption || 'Photo';
  return (
    <View
      accessible
      accessibilityLabel={`${title}. Update Tally to view this photo`}
      style={[styles.photo, { backgroundColor: c.surfaceAlt }]}
    >
      <Ionicons name="image-outline" size={24} color={c.textMuted} />
      <View style={styles.photoText}>
        <Text style={[styles.photoTitle, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.photoHint, { color: c.textMuted }]}>Update Tally to view this photo</Text>
      </View>
    </View>
  );
}

function BlockView({ block, selectable, c }: { block: Block; selectable: boolean; c: Palette }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <Text style={[styles.body, { color: c.text }]} selectable={selectable}>
          <Inline nodes={block.children} c={c} />
        </Text>
      );
    case 'heading':
      return (
        <Text
          accessibilityRole="header"
          style={[block.level === 1 ? styles.h1 : styles.h2, { color: c.text }]}
          selectable={selectable}
        >
          <Inline nodes={block.children} c={c} />
        </Text>
      );
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item, i) => (
            <View key={i} style={[styles.item, item.depth === 1 && styles.nested]}>
              <Text style={[styles.body, styles.marker, { color: c.textMuted }]}>
                {item.number !== null ? `${item.number}.` : item.depth === 1 ? '◦' : '•'}
              </Text>
              <Text style={[styles.body, styles.itemText, { color: c.text }]} selectable={selectable}>
                <Inline nodes={item.children} c={c} />
              </Text>
            </View>
          ))}
        </View>
      );
    case 'quote':
      return (
        <View style={[styles.quote, { borderLeftColor: c.border }]}>
          <Text style={[styles.body, { color: c.textMuted }]} selectable={selectable}>
            <Inline nodes={block.children} c={c} />
          </Text>
        </View>
      );
    case 'code':
      return (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          keyboardShouldPersistTaps="handled"
          style={[styles.codeBlock, { backgroundColor: c.surfaceAlt }]}
          contentContainerStyle={styles.codeContent}
        >
          <Text style={[styles.code, NO_WRAP, { color: c.text }]} selectable={selectable}>
            {block.text}
          </Text>
        </ScrollView>
      );
    case 'image': {
      // Remote images are never loaded: a link to one is shown as a link.
      const target = classifyImage(block.target);
      if (target.kind === 'attachment') return <PhotoPlaceholder caption={block.alt} c={c} />;
      if (target.kind === 'link') {
        const label = block.alt || target.url;
        return (
          <Text style={[styles.body, { color: c.text }]} selectable={selectable}>
            <Inline nodes={[{ type: 'link', url: target.url, children: [{ type: 'text', text: label }] }]} c={c} />
          </Text>
        );
      }
      return (
        <Text style={[styles.body, { color: c.text }]} selectable={selectable}>
          {block.raw}
        </Text>
      );
    }
    default: {
      // A block type from a newer version of the app: show its source rather than crash.
      const unknown: { raw: string } = block;
      return (
        <Text style={[styles.body, { color: c.text }]} selectable={selectable}>
          {unknown.raw}
        </Text>
      );
    }
  }
}

// A note's Markdown (see @tally/core/markdown) as native text. `selectable` is off where holding the
// text does something else.
export function NoteContent({ content, selectable = true }: { content: string; selectable?: boolean }) {
  const c = usePalette();
  const blocks = useMemo(() => parseMarkdown(content), [content]);
  if (blocks.length === 0) return <Text style={[styles.body, { color: c.textMuted }]}>No content</Text>;
  return (
    <View style={styles.container}>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} selectable={selectable} c={c} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  body: { fontSize: 16, lineHeight: 22 },
  h1: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  inlineCode: { fontFamily: MONO },
  link: { textDecorationLine: 'underline' },
  list: { gap: 4 },
  item: { flexDirection: 'row' },
  nested: { marginLeft: 24 },
  marker: { width: 28, textAlign: 'right', paddingRight: 8 },
  itemText: { flex: 1 },
  quote: { borderLeftWidth: 3, paddingLeft: 12 },
  codeBlock: { borderRadius: 8 },
  codeContent: { padding: 10 },
  code: { fontFamily: MONO, fontSize: 14, lineHeight: 20 },
  photo: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10 },
  photoText: { flex: 1, gap: 2 },
  photoTitle: { fontSize: 15, fontWeight: '500' },
  photoHint: { fontSize: 13 },
});
