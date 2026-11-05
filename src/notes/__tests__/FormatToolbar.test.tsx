import { fireEvent, render, screen } from '@testing-library/react-native';

import { light } from '@/theme/colors';

import { FormatToolbar } from '../FormatToolbar';

describe('<FormatToolbar />', () => {
  it.each([
    ['Bold', 'bold'],
    ['Italic', 'italic'],
    ['Strikethrough', 'strike'],
    ['Inline code', 'code'],
    ['Heading', 'heading'],
    ['Bulleted list', 'bullet'],
    ['Numbered list', 'numbered'],
    ['Quote', 'quote'],
    ['Code block', 'codeBlock'],
    ['Link', 'link'],
  ])('has a labelled %s button', async (label, action) => {
    const onAction = jest.fn();
    await render(<FormatToolbar onAction={onAction} c={light} />);
    await fireEvent.press(screen.getByRole('button', { name: label }));
    expect(onAction).toHaveBeenCalledWith(action);
  });
});
