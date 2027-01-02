# Changelog

## [1.2.1](https://github.com/juliencastera/notes-app/compare/v1.2.0...v1.2.1) (2027-01-02)


### Bug Fixes

* **app:** put our icon on the Windows installer and uninstaller ([8ad684c](https://github.com/juliencastera/notes-app/commit/8ad684c4127f339ba2fa4cca4daf5fadc5834c6a))
* **app:** wait until writing is over before syncing ([ef2a2da](https://github.com/juliencastera/notes-app/commit/ef2a2da10f9b27c37edf4957c8cb0c671556825b))
* **sync:** remove from GitHub the images no note shows anymore ([c922294](https://github.com/juliencastera/notes-app/commit/c9222945d44cd2c317acba13b1843bf379cfef7b))

## [1.2.0](https://github.com/juliencastera/notes-app/compare/v1.1.2...v1.2.0) (2027-01-01)


### Features

* **app:** say what the app does for you, in plain words ([a6b6943](https://github.com/juliencastera/notes-app/commit/a6b6943a5aab92197b645c8fd658dd87a77b1ce6))
* **app:** share a note with a link ([93cbd6e](https://github.com/juliencastera/notes-app/commit/93cbd6eb7ee91c1f5f9097ac0559fa0b16f4bc64))
* **brand:** redraw the logo as one check across the list and the file ([8ee8e02](https://github.com/juliencastera/notes-app/commit/8ee8e0245b3f0ee3bd3a927f340853da48d30425))
* **core:** render a note as safe HTML for a shared page ([fd2ee9b](https://github.com/juliencastera/notes-app/commit/fd2ee9b1e1d0b164e33c89f2262d9b213b0ab60a))
* **server:** give shared pages the look of the site ([e06de81](https://github.com/juliencastera/notes-app/commit/e06de8142181e33368ae4b209042276368d39e5c))
* **server:** serve a static site at the root when asked ([a5e3079](https://github.com/juliencastera/notes-app/commit/a5e3079fe959a06fbd29b41288be1ed8e9fc335f))
* **server:** share a note by link, with an expiry and an optional password ([a345a66](https://github.com/juliencastera/notes-app/commit/a345a660b10b6b62cf249152f5426a248e234459))
* **site:** open on the moment you forgot ([f97f2be](https://github.com/juliencastera/notes-app/commit/f97f2be188444225911bfca263f2da03dec7c61d))
* **site:** present the app on a landing page ([7c9e2c9](https://github.com/juliencastera/notes-app/commit/7c9e2c9460797fe6353cabb75dc5c8a9651d319e))
* **site:** redesign the landing page around one need ([82ddb1f](https://github.com/juliencastera/notes-app/commit/82ddb1f6c7f597ff4d8d4f570552c3793b564be8))


### Bug Fixes

* **app:** show our icon on Ubuntu instead of the theme's notepad ([9846a71](https://github.com/juliencastera/notes-app/commit/9846a716e5c9c508ed865062eb925f01e5f98888))
* **server:** keep a proxy from rewriting a shared page ([8698b25](https://github.com/juliencastera/notes-app/commit/8698b25499328130e3b78caf3884c11055b20b85))
* **site:** close the thin line under the header on scaled screens ([c4f2040](https://github.com/juliencastera/notes-app/commit/c4f2040ec14aaf02a798690c43b3c45d762b70ff))

## [1.1.2](https://github.com/juliencastera/notes-app/compare/v1.1.1...v1.1.2) (2027-01-01)


### Bug Fixes

* **app:** accept ~/Notes as the notes folder and refuse a partial path ([d07919d](https://github.com/juliencastera/notes-app/commit/d07919d4a96bd447f942d5fd3592cb8107386670))
* **app:** drop strikethrough marks from note excerpts ([d010793](https://github.com/juliencastera/notes-app/commit/d010793b8b36b70055283ecd7ee1210c48e9419d))
* **app:** keep a new notebook name during a vault reading, and say when an undo finds its notes in the trash ([866158c](https://github.com/juliencastera/notes-app/commit/866158c978553d728ccfbeeed9c2ff6c0e3f7988))
* **app:** keep the first letters of a search out of the note ([c9a24bd](https://github.com/juliencastera/notes-app/commit/c9a24bd31d837fa61248e2dcdfc4eeb64c2ffd76))
* **app:** keep the settings whole if the PC stops while writing them ([01966f6](https://github.com/juliencastera/notes-app/commit/01966f6b2e373686fa11aa9c70daac9e787d55e1))
* **app:** let the arrows walk the trash as soon as the keyboard opens it ([2bc7bac](https://github.com/juliencastera/notes-app/commit/2bc7bac7c0c11d8ec7f8259ce954bfa6d4a94f61))
* **app:** stay in place in the settings after connecting a server ([5a229b2](https://github.com/juliencastera/notes-app/commit/5a229b2cbe9d7fa2ee807c986242e8f9c14a3839))
* **app:** tell which form a server address needs ([2b16f16](https://github.com/juliencastera/notes-app/commit/2b16f16c01805e62668a995a62540e39d99e8b19))
* **app:** translate two labels left in French ([244db1a](https://github.com/juliencastera/notes-app/commit/244db1a5e33e67d6ace0c2208954890a835446b1))
* **core:** keep reading and saving notes while another program or a sync touches them ([3c01dd2](https://github.com/juliencastera/notes-app/commit/3c01dd201053b52b691421b10ac5d191e5831622))
* **core:** say plainly why a vault folder can't be opened ([283b0b7](https://github.com/juliencastera/notes-app/commit/283b0b7f0bd6990a65bcc26df602cc841f4ac2bc))
* **core:** write the Windows-only retry without a loop that is empty on Linux ([61402cf](https://github.com/juliencastera/notes-app/commit/61402cfed360acaa587a4bb3e00bf82b5c3baae1))
* **editor:** keep an HTML block or a rule when writing starts in a note that holds only that ([3de0e30](https://github.com/juliencastera/notes-app/commit/3de0e3092ba0bdf0b980d793d1ec335ea1bea3ab))
* **editor:** keep pasted Markdown and literal line starts the same after reopening ([b1c0ea8](https://github.com/juliencastera/notes-app/commit/b1c0ea8d15f9fd73a80b40d30a647b57b9c447ac))
* **editor:** keep what is typed after a linked note out of its link ([772a6fb](https://github.com/juliencastera/notes-app/commit/772a6fbf3b5b80a2448e6c7d94bc7039aeabe6d9))
* **editor:** let images be dropped into a note on Windows ([118bcec](https://github.com/juliencastera/notes-app/commit/118bcec4c64467013e9d06ea1f9193482954b861))
* **editor:** paste Markdown that contains HTML with its headings and lists ([ce8b089](https://github.com/juliencastera/notes-app/commit/ce8b089f902820e0515cad8b7f43952af13d4814))
* **editor:** save images pasted on Linux instead of losing them ([afd4909](https://github.com/juliencastera/notes-app/commit/afd4909ebdd472c574df88258172f72c35956152))
* **editor:** send text typed right after the title to the note, and number all selected todos ([6f12ab2](https://github.com/juliencastera/notes-app/commit/6f12ab2100d3622c5073d36011693e04d7c37abd))
* **editor:** stop closing HTML tags while typing Markdown ([b584fd6](https://github.com/juliencastera/notes-app/commit/b584fd6f3882bb9875dc4fb0e034bffb3ea32207))
* **reminders:** shorten endless todos instead of blocking every later reminder ([a8923b7](https://github.com/juliencastera/notes-app/commit/a8923b7f2ca093fa2375e2de8eed4544b894b740))
* **sync:** free the sync lock at once on Linux, even while git starts elsewhere ([a4b108b](https://github.com/juliencastera/notes-app/commit/a4b108b41e9752d639e7c3c9d3776be343a9312f))
* **sync:** recover from every lock git leaves behind when the power goes out ([ee14d86](https://github.com/juliencastera/notes-app/commit/ee14d86093d49f23924f6d9bf2f5d14bcf61c23f))
* **sync:** sync on a PC without a git identity, or with signing or hooks set for every repository ([a642dc2](https://github.com/juliencastera/notes-app/commit/a642dc2068cedfed7f9f1696d1f0c5aa42607edf))

## [1.1.1](https://github.com/juliencastera/notes-app/compare/v1.1.0...v1.1.1) (2027-01-01)


### Bug Fixes

* **sync:** explain a missing repository in plain words on Linux too ([e0b6eba](https://github.com/juliencastera/notes-app/commit/e0b6ebacad080f7b2b28723b635f6366b6c70fa2))

## [1.1.0](https://github.com/juliencastera/notes-app/compare/v1.0.0...v1.1.0) (2026-12-31)


### Features

* **app:** add an English interface, following the system language at first start ([87ae79f](https://github.com/juliencastera/notes-app/commit/87ae79fe5fa1293da3802b202b91472aad648ac1))
* **core:** tell refusals in French or English ([75cd02b](https://github.com/juliencastera/notes-app/commit/75cd02bf1b8fccfafaa83241c6f93eaebe475c0f))


### Bug Fixes

* **sync:** say how to connect a computer to GitHub ([be37237](https://github.com/juliencastera/notes-app/commit/be372374fe377ef2cca151fc7e3135adb566e543))

## 1.0.0 (2026-12-31)


### Features

* **app:** add a todo from the todos view ([1b5fc49](https://github.com/juliencastera/notes-app/commit/1b5fc49c938bbf60dde1d04068382f484bd81cf8))
* **app:** add the notes, search, todos and linking screens ([451ec71](https://github.com/juliencastera/notes-app/commit/451ec71d55a2f2198b9b966caca4fb222893a1fb))
* **app:** browse a note's previous versions and go back to one ([7566b4e](https://github.com/juliencastera/notes-app/commit/7566b4edb10465a6fe221d9d9993cc74fe46667f))
* **app:** browse, restore and empty the trash, with automatic cleanup ([6f8288d](https://github.com/juliencastera/notes-app/commit/6f8288d06be02a2fcfd70635426b46281fb0d8db))
* **app:** centre the page, add a focus mode and compact the header in small windows ([69d3eaf](https://github.com/juliencastera/notes-app/commit/69d3eaff0b72e87ee209bfbfde10fb99e514bb0b))
* **app:** change shortcuts from the settings ([17c4499](https://github.com/juliencastera/notes-app/commit/17c4499e5d8d34271663e86232b92dec9e7dbaca))
* **app:** choose a theme on each computer, light or dark ([b1374d3](https://github.com/juliencastera/notes-app/commit/b1374d3b0ea7ac97cb98bf67550967013b9437ba))
* **app:** colour tags, notebooks and priorities everywhere ([bceabf8](https://github.com/juliencastera/notes-app/commit/bceabf808ec9878387b24dbe67ba1d3940a887b5))
* **app:** fold the notebooks and the tags in the sidebar ([749550a](https://github.com/juliencastera/notes-app/commit/749550aa53eb551d4fcc481c85e4ddd0abb99945))
* **app:** group finished todos by day, then by month ([9f84ab8](https://github.com/juliencastera/notes-app/commit/9f84ab85903f7792d9fe0c299e215f853fb512fc))
* **app:** group the note list by date ([3cfde7f](https://github.com/juliencastera/notes-app/commit/3cfde7fdd0655f525c57975669ef809a456ec04c))
* **app:** install new versions from the app itself ([4cbf0b9](https://github.com/juliencastera/notes-app/commit/4cbf0b9e3c3f5c10be63f3b1601e7f4cc86f70e8))
* **app:** jump to a heading from the outline of a long note ([cbe1f12](https://github.com/juliencastera/notes-app/commit/cbe1f12a1ac5db2a7b621193e6840026adc0b3d4))
* **app:** keep checklists out of Todos and pin a note without a message ([e2a6653](https://github.com/juliencastera/notes-app/commit/e2a6653dca020afc7526d9d02ab37ae1453d36f1))
* **app:** keep every shortcut in one registry, with local and synced changes ([203b27a](https://github.com/juliencastera/notes-app/commit/203b27a3e52247d837245ed153fe07e9adead01a))
* **app:** keep today's finished todos in the default view ([5c2f7cc](https://github.com/juliencastera/notes-app/commit/5c2f7cc45d94563acb9b2fe4094c9b0ebc3ff6d6))
* **app:** listen to the server and look for new versions ([692e035](https://github.com/juliencastera/notes-app/commit/692e035b77389dc22adc65189b6bd824672cc70d))
* **app:** make the note header clearer and coloured ([c52fbbc](https://github.com/juliencastera/notes-app/commit/c52fbbcbbc5e25ff72b9e4daf55ecf229c3186ac))
* **app:** name in tooltips the shortcuts of the sidebar, and what the close button does ([d2d621a](https://github.com/juliencastera/notes-app/commit/d2d621abeec6a616697de6cf1b29b95d6413f91c))
* **app:** name untitled notes by their text, drop blank ones and go back to where you were ([70864c2](https://github.com/juliencastera/notes-app/commit/70864c2e15d9360a4431906d44cb0fa44871b87c))
* **app:** offer more actions on right click ([ca21d85](https://github.com/juliencastera/notes-app/commit/ca21d8548548a5c6fa9da6a0ac12c091ba6a24e4))
* **app:** open a profile by the hour or always the same one ([a508a19](https://github.com/juliencastera/notes-app/commit/a508a197eea5996ea5313e5fcba332e52fed3adc))
* **app:** open a shortcuts guide with F1 ([1b7aeeb](https://github.com/juliencastera/notes-app/commit/1b7aeebf6150fc2b05e0dc562b0c3ad8167f7388))
* **app:** open search results at the matching passage and find inside a note ([a55f465](https://github.com/juliencastera/notes-app/commit/a55f465eaa371ef1cee2dda2acf4bcfd667f9100))
* **app:** open submenus beside their item on hover ([c34c8bd](https://github.com/juliencastera/notes-app/commit/c34c8bdaba1f18e7833556f13ef5318aad2a62ea))
* **app:** open the palette from a button at the top of the sidebar ([3a943d7](https://github.com/juliencastera/notes-app/commit/3a943d7576ffefa6a451ff334144e2184c164894))
* **app:** open the shortcuts guide from the profile menu ([0a1d4dc](https://github.com/juliencastera/notes-app/commit/0a1d4dc6d207c2dce4a93754ef585198d8255f02))
* **app:** open the vault in a Tauri window ([789ecb3](https://github.com/juliencastera/notes-app/commit/789ecb3e5ecb8a36333fdec993a980f45f0a673f))
* **app:** pick a reminder in 15 min, 30 min, 1 h or 2 h with one click ([bf55d94](https://github.com/juliencastera/notes-app/commit/bf55d94be4184726f2b6d3631c1db48b76aa2819))
* **app:** pick several notes and drag them to a notebook, a tag or the trash ([e25f070](https://github.com/juliencastera/notes-app/commit/e25f0703ad6067faaffbc3b12ae194fa5f84ec17))
* **app:** pin notes to the top of their notebook and of all notes ([20a0c21](https://github.com/juliencastera/notes-app/commit/20a0c21a944641b5da131531587f4b6f071f0619))
* **app:** pin, reorder and illustrate notebooks ([b9f1291](https://github.com/juliencastera/notes-app/commit/b9f12914b4d32872c9168cf6e8472f9e11c14d3f))
* **app:** postpone every late todo at once ([0f78fc0](https://github.com/juliencastera/notes-app/commit/0f78fc04b8f461eec65c13001791338eb7b7423b))
* **app:** preview trashed notes without restoring them ([f7aa937](https://github.com/juliencastera/notes-app/commit/f7aa9376e8f5a41d0427781afcfeac6d4012eaef))
* **app:** reach notebooks, tags and note actions from Ctrl+K and show notebook icons with notes ([edc8c24](https://github.com/juliencastera/notes-app/commit/edc8c24db4dfbfed47edb997ed99b06f27f4df14))
* **app:** read due dates in words when settling a conflict ([f03ebe4](https://github.com/juliencastera/notes-app/commit/f03ebe43a60cd7c0ef133b1a2fbed999ed854d54))
* **app:** repeat a todo every day, week or month ([fd7ecf1](https://github.com/juliencastera/notes-app/commit/fd7ecf1ad097d3abcfae6a9e3b8851193cf4b8ab))
* **app:** replace the todo filter lists with two tabs and one button ([dff257c](https://github.com/juliencastera/notes-app/commit/dff257c9be6b2e9d9414f4476240ea633c479620))
* **app:** resize the notebooks and the note list by dragging their edge ([41a9781](https://github.com/juliencastera/notes-app/commit/41a9781fe9862db1ed6ab098b72d82d16c7b41d8))
* **app:** say how many todos a note has left, and tick them from its header ([659d21e](https://github.com/juliencastera/notes-app/commit/659d21e77778080623c7d348c4c3cf56c45f2a39))
* **app:** search the text of the notes from the palette ([a2b364a](https://github.com/juliencastera/notes-app/commit/a2b364a43de2daccad57263310b4fe31bb204910))
* **app:** set up another computer with a single code ([f787aff](https://github.com/juliencastera/notes-app/commit/f787affccfcae775e4c85655a407d578a775929f))
* **app:** show and tick real checkboxes in numbered lists ([eebd797](https://github.com/juliencastera/notes-app/commit/eebd797ac8536ee27f018cb82a5c5d378733c378))
* **app:** show every edit at once and save it in the background ([8454c89](https://github.com/juliencastera/notes-app/commit/8454c89284a28323849a39e74ed48c0dce120a1c))
* **app:** show every note when the notes shortcut is pressed again ([e32210d](https://github.com/juliencastera/notes-app/commit/e32210deec5a9ca7f1fffe6799467f75cf804527))
* **app:** show in the list how many todos each note has left ([5f6d670](https://github.com/juliencastera/notes-app/commit/5f6d67088241f4aae74492954346e41f01222fa6))
* **app:** show one profile at a time, each with its own color ([864ea6a](https://github.com/juliencastera/notes-app/commit/864ea6ad5f6c0547d79cafd2d387f3d706a79fcb))
* **app:** show real checkboxes in past versions and conflicts ([5762336](https://github.com/juliencastera/notes-app/commit/576233662990e31827544dd36a1c3761de5e495f))
* **app:** show the shortcut that switches profile where the profile is chosen ([4418e75](https://github.com/juliencastera/notes-app/commit/4418e75c704c16ed3212edf538ffcc5006df1c86))
* **app:** show the shortcuts of the trash and past versions on their buttons ([1c43ef9](https://github.com/juliencastera/notes-app/commit/1c43ef9c9073b95ac07ea80ed56344fd62e6247f))
* **app:** show the shortcuts to search and write, and one invitation when a list is empty ([220e0de](https://github.com/juliencastera/notes-app/commit/220e0de852aa565bf5d96c01d4dcb6dba7f59505))
* **app:** show which profile the shortcut switched to ([e0ceda5](https://github.com/juliencastera/notes-app/commit/e0ceda5c905db257498a7192b88744932b2abfd2))
* **app:** understand due dates written in French when adding a todo ([8251729](https://github.com/juliencastera/notes-app/commit/8251729ffbbeb61060fca8bdd2edd1ace8796288))
* **cli:** add the notes command line ([cb526f8](https://github.com/juliencastera/notes-app/commit/cb526f85b47ce1f4dab5664d298b2384113e366a))
* **conflicts:** compare two versions of a note passage by passage ([5be0ac3](https://github.com/juliencastera/notes-app/commit/5be0ac3417d30de0238669420be8664591fc0dae))
* **conflicts:** settle a conflict side by side ([9657dae](https://github.com/juliencastera/notes-app/commit/9657dae838599d03bbbf3d23e0dc291896500345))
* **core:** edit todos in place, rename and remove notebooks ([0eaf94c](https://github.com/juliencastera/notes-app/commit/0eaf94cab328803d719477269dee94385a1eadb8))
* **core:** keep a pinned flag in notes ([0d29b9d](https://github.com/juliencastera/notes-app/commit/0d29b9ddf26fa60e33d3f07ca7cb3a183430e8dc))
* **core:** keep a synced colour for each tag ([ed56334](https://github.com/juliencastera/notes-app/commit/ed56334204fcea59b0a35344e6eba55eff377694))
* **core:** keep deleted notes and notebooks in a synced trash ([e239e51](https://github.com/juliencastera/notes-app/commit/e239e51b14fe41579bab0598ca41185e0773ce5e))
* **core:** let a note keep its boxes out of the todos ([c8cf8c4](https://github.com/juliencastera/notes-app/commit/c8cf8c41b0d4701811a07baeb169868658e2ed51))
* **core:** let the server copy send a change to the repository ([136660d](https://github.com/juliencastera/notes-app/commit/136660d926c34e3a612ec57fc5b2a294d79781aa))
* **core:** read, index and sync notes ([35a44a6](https://github.com/juliencastera/notes-app/commit/35a44a67c8dc3ad86f1deeeae716b2cef838c98c))
* **core:** record when todos are done, repeat, postpone and add them ([22c81f8](https://github.com/juliencastera/notes-app/commit/22c81f80e636aa6d543eda9750db55721dd609dc))
* **core:** store notebook icon, colour, pin and order ([0eeef24](https://github.com/juliencastera/notes-app/commit/0eeef24edb986446f7cab6abf5f5c1851a69546f))
* **core:** sync the changed shortcuts, line by line like tag colors ([ec3c560](https://github.com/juliencastera/notes-app/commit/ec3c560c22dad0d4ea2110d51e28115a9b869cdc))
* **editor:** add tables with a size picker and in-place controls ([d427941](https://github.com/juliencastera/notes-app/commit/d427941831055daa5e8a324a85ccc120b6331e73))
* **editor:** edit Markdown as rich text without altering untouched blocks ([6c07826](https://github.com/juliencastera/notes-app/commit/6c07826e765ce290e15de6fc5436f8b84929e02a))
* **editor:** note when a todo is ticked and write the next repeated one ([3124443](https://github.com/juliencastera/notes-app/commit/31244439c859eb97a9b6862f7ef44c53ff8956f4))
* **import:** import notes straight from the Joplin profile ([103458c](https://github.com/juliencastera/notes-app/commit/103458c99beb0293bbf0c395c31d04592ceceaf7))
* **import:** offer the Joplin import in the app ([97d4fb1](https://github.com/juliencastera/notes-app/commit/97d4fb1340755fa1d9e32ee825413f7189fdab42))
* **profiles:** sort notes and notebooks into profiles within the same repository ([005ac8e](https://github.com/juliencastera/notes-app/commit/005ac8e7c370d42303a433ae843f38aaa385b952))
* **server:** add the Docker image and name GitHub's host keys ([86a9667](https://github.com/juliencastera/notes-app/commit/86a966728800b6cf4663939c48d3c12055cb6a1f))
* **server:** check Telegram without sending a message by default ([b7c7ea6](https://github.com/juliencastera/notes-app/commit/b7c7ea6dd24f0624091fd4c46c29630cb3b9dc93))
* **server:** send Telegram reminders, fill Google Calendar and tell computers about news ([6888ba6](https://github.com/juliencastera/notes-app/commit/6888ba6ee7dff0b7c8641330f2fac0044137f7fa))
* **server:** snooze a reminder or tick its todo from Telegram ([5ac861d](https://github.com/juliencastera/notes-app/commit/5ac861d5544bfd74f38a548468a5b69deb1455ff))
* **sync:** plan a sync after each pause and look for news every minute ([1d6bcc8](https://github.com/juliencastera/notes-app/commit/1d6bcc8f3be1cdc8f0a98ecea7f3ee8acef112e4))
* **sync:** sync in the background without opening a sign-in window ([fc48590](https://github.com/juliencastera/notes-app/commit/fc485901584f603aed562c2c295eeeb02ce0a491))
* **sync:** sync on its own and keep the caret in place when a note changes elsewhere ([5a0d68e](https://github.com/juliencastera/notes-app/commit/5a0d68e168e2b2f0ada5bdb0a6b3b0abb072a175))


### Bug Fixes

* **app:** keep app shortcuts ahead of the editor's own ([284e1f2](https://github.com/juliencastera/notes-app/commit/284e1f212eb3ecb2ab41ad8f7982c5d9b5ec9607))
* **app:** keep shortcuts, deletion and titles to what is on screen ([4ba45f3](https://github.com/juliencastera/notes-app/commit/4ba45f3a6b9ef9986a942b6bd8c50920d789441e))
* **app:** leave room for wider fonts in the reminder panel ([c3ddb99](https://github.com/juliencastera/notes-app/commit/c3ddb99556190b2a84bff98012cc89c9e33e7d4e))
* **app:** open links once and keep note links out of the browser ([1586a14](https://github.com/juliencastera/notes-app/commit/1586a14aba0e75b376b855f33f26d6251c395e19))
* **app:** scroll to the exact todo when opening it, not to the top of its list ([134eb7a](https://github.com/juliencastera/notes-app/commit/134eb7a8c6c1ed9190c294a8e310b4ab46844aae))
* **app:** show the window once its page is painted ([378b063](https://github.com/juliencastera/notes-app/commit/378b0635b3b1b827852c0e1592755715414d159e))
* **app:** show todos separated by blank lines, or ticked with a capital X, as checkboxes ([e674d94](https://github.com/juliencastera/notes-app/commit/e674d947cf405f2c1ce5b7bf12d0b87ec49a2730))
* **app:** word the message about a restored version correctly for today and yesterday ([c676e2e](https://github.com/juliencastera/notes-app/commit/c676e2edf204240d42f1a850af6388b4ef12c800))
* **conflicts:** keep discarded versions readable in the dark theme ([a1e791f](https://github.com/juliencastera/notes-app/commit/a1e791f677fbd8b1ba513be03d08ff5b5aa882a0))
* **conflicts:** say what a conflict copy holds, whichever computer wrote it ([cdd356d](https://github.com/juliencastera/notes-app/commit/cdd356db027084c40488167c86882427cbf4f06a))
* **core:** find words that start a nested list ([eaafcab](https://github.com/juliencastera/notes-app/commit/eaafcab37be854a2e37104b18d2444c59ceba487))
* **editor:** keep due dates and reminders as chips when selected ([30ef189](https://github.com/juliencastera/notes-app/commit/30ef1891be91ade100e80a88c8463ae64c9e2379))
* **sync:** explain connection errors in plain words ([35aadeb](https://github.com/juliencastera/notes-app/commit/35aadeb4200de43eaf7121b72fe8896f94bfc94e))
* **sync:** lift a git lock left behind by a power cut ([7137b5d](https://github.com/juliencastera/notes-app/commit/7137b5ddbca4147f8850bd1763ccb384ecae673b))
