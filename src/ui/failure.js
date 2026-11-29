// The notice shown instead of a blank or frozen page.

const MESSAGES = {
  graphics: {
    title: 'The picture stopped',
    text: 'The browser shut down the 3D graphics, most likely because it ran short of memory. '
      + 'Close other tabs and apps, then reload.',
  },
  start: {
    title: 'Could not start',
    text: 'Something failed while loading. Check the connection and reload. '
      + 'The app needs a recent browser (iPadOS or iOS 16.4 or later).',
  },
};

/** Shows the notice for 'graphics' or 'start', with the error's own words if there is one. */
export function showFailure(kind, error) {
  const box = document.getElementById('failure');
  if (!box.hidden) return; // the first failure is the one that explains the rest
  box.querySelector('h1').textContent = MESSAGES[kind].title;
  box.querySelector('p').textContent = MESSAGES[kind].text;
  box.querySelector('.detail').textContent = error?.message ?? '';
  box.querySelector('button').onclick = () => location.reload();
  box.hidden = false;
}
