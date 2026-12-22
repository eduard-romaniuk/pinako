Pinako uses REST API for all operations.



# Table of contents

1. [General rules](#general-rules)

   - [Authentication](#authentication)
   - [User token authentication](#user-token-authentication)
   - [Image files](#image-files)
   - [Basic requests](#basic-requests)
   - [File uploads](#file-uploads)
   - [Error handling](#error-handling)
   - [Field selecting](#field-selecting)
   - [Versioning](#versioning)
   - [Webhooks](#webhooks)

2. [API reference](#api-reference)

    - Tag categories
        - [Listing tag categories](#listing-tag-categories)
        - [Creating tag category](#creating-tag-category)
        - [Updating tag category](#updating-tag-category)
        - [Getting tag category](#getting-tag-category)
        - [Deleting tag category](#deleting-tag-category)
        - [Setting default tag category](#setting-default-tag-category)
    - Tags
        - [Listing tags](#listing-tags)
        - [Suggesting tags](#suggesting-tags)
        - [Creating tag](#creating-tag)
        - [Updating tag](#updating-tag)
        - [Getting tag](#getting-tag)
        - [Deleting tag](#deleting-tag)
        - [Merging tags](#merging-tags)
        - [Listing tag siblings](#listing-tag-siblings)
    - Items
        - [Listing items](#listing-items)
        - [Summing up items](#summing-up-items)
        - [Listing source sites](#listing-source-sites)
        - [Editing tags of many items](#editing-tags-of-many-items)
        - [Creating item](#creating-item)
        - [Saving from the browser](#saving-from-the-browser)
        - [Following a save from the browser](#following-a-save-from-the-browser)
        - [Stopping a save from the browser](#stopping-a-save-from-the-browser)
        - [Checking which addresses are saved](#checking-which-addresses-are-saved)
        - [Updating item](#updating-item)
        - [Getting item](#getting-item)
        - [Getting around item](#getting-around-item)
        - [Deleting item](#deleting-item)
        - [Merging items](#merging-items)
        - [Restoring item from the Trash](#restoring-item-from-the-trash)
        - [Emptying the Trash](#emptying-the-trash)
        - [Reverse image search](#reverse-image-search)
        - [Creating a link for reverse image search](#creating-a-link-for-reverse-image-search)
        - [Exporting items as a zip](#exporting-items-as-a-zip)
        - [Downloading a zip export](#downloading-a-zip-export)
        - [Finding duplicates](#finding-duplicates)
        - [Marking a pair as not duplicates](#marking-a-pair-as-not-duplicates)
        - [Forgetting not-duplicates marks](#forgetting-not-duplicates-marks)
    - Auto-tagging
        - [Auto-tagging an item](#auto-tagging-an-item)
        - [Auto-tagging items](#auto-tagging-items)
        - [Getting auto-tagging status](#getting-auto-tagging-status)
        - [Listing jobs](#listing-jobs)
        - [Retrying and cancelling jobs](#retrying-and-cancelling-jobs)
        - [Clearing failed jobs](#clearing-failed-jobs)
        - [Getting import folder status](#getting-import-folder-status)
        - [Checking the import folder now](#checking-the-import-folder-now)
    - Folders
        - [Listing folders](#listing-folders)
        - [Creating folder](#creating-folder)
        - [Updating folder](#updating-folder)
        - [Getting folder](#getting-folder)
        - [Deleting folder](#deleting-folder)
        - [Listing folder items](#listing-folder-items)
        - [Adding items to folder](#adding-items-to-folder)
        - [Removing items from folder](#removing-items-from-folder)
        - [Filing boards into folder](#filing-boards-into-folder)
        - [Removing boards from folder](#removing-boards-from-folder)
    - Boards
        - [Listing boards](#listing-boards)
        - [Creating board](#creating-board)
        - [Getting board](#getting-board)
        - [Updating board](#updating-board)
        - [Deleting board](#deleting-board)
        - [Duplicating board](#duplicating-board)
        - [Adding items to board](#adding-items-to-board)
        - [Updating board preview](#updating-board-preview)
    - Drawing practice
        - [Listing practice plans](#listing-practice-plans)
        - [Creating practice plan](#creating-practice-plan)
        - [Getting practice plan](#getting-practice-plan)
        - [Updating practice plan](#updating-practice-plan)
        - [Deleting practice plan](#deleting-practice-plan)
        - [Listing practice sessions](#listing-practice-sessions)
        - [Creating practice session](#creating-practice-session)
        - [Getting practice session](#getting-practice-session)
        - [Deleting practice session](#deleting-practice-session)
        - [Practice stats](#practice-stats)
        - [Adding practice drawing](#adding-practice-drawing)
        - [Replacing practice drawing](#replacing-practice-drawing)
        - [Rotating practice drawing](#rotating-practice-drawing)
        - [Deleting practice drawing](#deleting-practice-drawing)
        - [Listing practice drawings of an item](#listing-practice-drawings-of-an-item)
    - Users
        - [Listing users](#listing-users)
        - [Creating user](#creating-user)
        - [Updating user](#updating-user)
        - [Getting user](#getting-user)
        - [Deleting user](#deleting-user)
    - User preferences
        - [Getting user preferences](#getting-user-preferences)
        - [Changing user preferences](#changing-user-preferences)
    - User Tokens
        - [Listing user tokens](#listing-user-tokens)
        - [Creating user token](#creating-user-token)
        - [Updating user token](#updating-user-token)
        - [Deleting user token](#deleting-user-token)
        - [Deleting user tokens](#deleting-user-tokens)
    - Password reset
        - [Opening file access](#opening-file-access)
        - [Closing file access](#closing-file-access)
        - [Checking file access](#checking-file-access)
        - [Password reset - step 1: mail request](#password-reset---step-1-mail-request)
        - [Password reset - step 2: checking the link](#password-reset---step-2-checking-the-link)
        - [Password reset - step 3: new password](#password-reset---step-3-new-password)
    - Snapshots
        - [Listing snapshots](#listing-snapshots)
    - Global info
        - [Getting global info](#getting-global-info)
        - [Getting statistics](#getting-statistics)
    - File uploads
        - [Uploading temporary file](#uploading-temporary-file)
        - [Uploading temporary files from a URL](#uploading-temporary-files-from-a-url)
        - [Getting gallery-dl status](#getting-gallery-dl-status)
        - [Updating gallery-dl](#updating-gallery-dl)
    - Server settings
        - [Getting server settings](#getting-server-settings)
        - [Changing server settings](#changing-server-settings)
        - [Previewing download file names](#previewing-download-file-names)
        - [Previewing a shorter Trash period](#previewing-a-shorter-trash-period)
    - Maintenance
        - [Getting maintenance status](#getting-maintenance-status)
        - [Counting disk space](#counting-disk-space)
        - [Rebuilding thumbnails](#rebuilding-thumbnails)
    - Updates
        - [Getting update status](#getting-update-status)
        - [Checking for updates](#checking-for-updates)
    - Backups
        - [Getting backup status](#getting-backup-status)
        - [Backing up now](#backing-up-now)
        - [Cancelling a backup](#cancelling-a-backup)

3. [Resources](#resources)

   - [User](#user)
   - [Micro user](#micro-user)
   - [User token](#user-token)
   - [Tag category](#tag-category)
   - [Tag](#tag)
   - [Micro tag](#micro-tag)
   - [Item](#item)
   - [Micro item](#micro-item)
   - [Folder](#folder)
   - [Micro folder](#micro-folder)
   - [Board](#board)
   - [Board document](#board-document)
   - [Practice plan](#practice-plan)
   - [Practice session](#practice-session)
   - [Practice drawing](#practice-drawing)
   - [Note](#note)
   - [Snapshot](#snapshot)
   - [Unpaged search result](#unpaged-search-result)
   - [Paged search result](#paged-search-result)
   - [Image search result](#image-search-result)

4. [Search](#search)



# General rules

## Authentication

Authentication is achieved by means of [basic HTTP
auth](https://en.wikipedia.org/wiki/Basic_access_authentication) or through the
use of [user token authentication](#user-token-authentication). For this
reason, it is recommended to connect through HTTPS. There are no sessions, so
every request must be authenticated; without it the API answers with
`NotSignedInError` and status 401. The only exceptions are
[getting global info](#getting-global-info), [creating user](#creating-user)
while registration is open, the password reset, and checking and closing
[file access](#opening-file-access). Available privileges depend on the user's
rank; a request the rank doesn't allow gets `AuthError` and status 403. The way
how rank translates to privileges is defined in the server's configuration.

It is recommended to add `?bump-login` GET parameter to the first request in a
client "session" (where the definition of a session is up to the client), so
that the user's last login time is kept up to date.

## User token authentication

User token authentication works similarly to [basic HTTP
auth](https://en.wikipedia.org/wiki/Basic_access_authentication). Because it
operates similarly to ***basic HTTP auth*** it is still recommended to connect
through HTTPS. The authorization header uses the type of `Token` and the
username and token are encoded as Base64 and sent as the second parameter.

Example header for user1:token-is-more-secure
```
Authorization: Token dXNlcjE6dG9rZW4taXMtbW9yZS1zZWN1cmU=
```

The benefit of token authentication is that beyond the initial login to acquire
the first token, there is no need to transmit the user password in plaintext
via basic auth. Additionally tokens can be revoked at anytime allowing a
cleaner interface for isolating clients from user credentials.

## Image files

The files under `/data/` that resources point to (`contentUrl`,
`thumbnailUrl`, `avatarUrl`, ...) open only for people who are signed in and may
view items (`items:view`), with one of:

- the same `Authorization` header as the API takes;
- the cookie from [opening file access](#opening-file-access), for browsers,
  whose image tags can't send that header;
- a [link for reverse image search](#creating-a-link-for-reverse-image-search),
  which opens one file for a minute.

Anyone else gets status 401, or 403 when their rank is too low. An ended sign-in can keep opening files for up to
a minute.

## Basic requests

Every request must use `Content-Type: application/json` and `Accept:
application/json`. An exception to this rule are requests that upload files.

## File uploads

Requests that upload files must use `multipart/form-data` encoding. Any request
that bundles user files, must send the request data (which is JSON) as an
additional file with the special name of `metadata` (whereas the actual files
must have names specific to the API that is being used.)

Alternatively, the server can download the files from the Internet on client's
behalf. In that case, the request doesn't need to be specially encoded in any
way. The files, however, should be passed as regular fields appended with a
`Url` suffix. For example, to use `http://example.com/file.jpg` in an API that
accepts a file named `content`, the client should pass
`{"contentUrl":"http://example.com/file.jpg"}` as a part of the JSON message
body.

Finally, in some cases the user might want to reuse one file between the
requests to save the bandwidth (for example, reverse search + consecutive
upload). In this case one should use [temporary file
uploads](#uploading-temporary-file), and pass the tokens returned by the API as
regular fields appended with a `Token` suffix. For example, to use previously
uploaded data, which was given token `deadbeef`, in an API that accepts a file
named `content`, the client should pass `{"contentToken":"deadbeef"}` as part
of the JSON message body. If the file with the particular token doesn't exist
or it has expired, the server will show an error.

## Error handling

All errors (except for unhandled fatal server errors) send relevant HTTP status
code together with JSON of following structure:

```json5
{
    "name": "Name of the error, e.g. 'ItemNotFoundError'",
    "title": "Generic title of error message, e.g. 'Not found'",
    "description": "Detailed description of what went wrong, e.g. 'User `hiro` not found."
}
```

List of possible error names:

- `MissingRequiredFileError`
- `MissingRequiredParameterError`
- `InvalidParameterError` (when trying to pass text when integer is expected etc.)
- `IntegrityError` (race conditions when editing the same resource)
- `SearchError`
- `NotSignedInError` (nobody is signed in, or the credentials are wrong or ended)
- `AuthError` (the user may not do this)
- `ItemNotFoundError`
- `ItemAlreadyUploadedError`
- `InvalidItemIdError`
- `InvalidItemSourceError`
- `InvalidItemContentError`
- `InvalidItemMergeError`
- `InvalidItemNoteError`
- `InvalidItemTagError`
- `InvalidItemDescriptionError`
- `FolderNotFoundError`
- `InvalidFolderIdError`
- `InvalidFolderNameError`
- `InvalidFolderDescriptionError`
- `InvalidFolderKindError`
- `InvalidFolderParentError`
- `InvalidFolderQueryError`
- `InvalidFolderSortError`
- `BoardNotFoundError`
- `InvalidBoardIdError`
- `InvalidBoardNameError`
- `InvalidBoardDocError`
- `InvalidBoardPreviewError`
- `TagCategoryNotFoundError`
- `TagCategoryAlreadyExistsError`
- `TagCategoryIsInUseError`
- `InvalidTagCategoryNameError`
- `InvalidTagCategoryColorError`
- `TagNotFoundError`
- `TagAlreadyExistsError`
- `InvalidTagNameError`
- `InvalidTagRelationError`
- `InvalidTagCategoryError`
- `InvalidTagDescriptionError`
- `InvalidTagTypeError`
- `UserNotFoundError`
- `UserAlreadyExistsError`
- `InvalidUserNameError`
- `InvalidEmailError`
- `InvalidPasswordError`
- `InvalidRankError`
- `InvalidAvatarError`
- `BackupError`
- `BackupRunningError`
- `DownloadError`
- `DownloadTooLargeError`
- `GalleryDlError`
- `InvalidDuplicateLevelError`
- `InvalidExpirationError`
- `InvalidFolderAutoTagsError`
- `InvalidFolderColorError`
- `InvalidFolderIconError`
- `InvalidItemNameError`
- `InvalidItemThumbnailCropError`
- `InvalidJobError`
- `InvalidNoteError`
- `InvalidPracticeDateError`
- `InvalidPracticeDrawingError`
- `InvalidPracticeDrawingIdError`
- `InvalidPracticePlanIdError`
- `InvalidPracticePlanNameError`
- `InvalidPracticePlanStepsError`
- `InvalidPracticeSessionError`
- `InvalidPracticeSessionIdError`
- `InvalidPrimaryColorsError`
- `InvalidResetTokenError`
- `InvalidTagLinkError`
- `ItemSummaryError`
- `JobNotFoundError`
- `MailFailedError`
- `MailOffError`
- `MissingOrExpiredRequiredFileError`
- `NoFlatImageError`
- `PracticeDrawingNotFoundError`
- `PracticePlanNotFoundError`
- `PracticeSessionNotFoundError`
- `RebuildRunningError`
- `SiteFetchError`
- `TooManyUrlsError`
- `UnsupportedUrlError`
- `ZipExportError`
- `ZipExportNotFoundError`
- `ProcessingError` (failed to generate thumbnail or download remote file)
- `ValidationError` (catch all for odd validation errors)


## Field selecting

For performance considerations, sometimes the client might want to choose the
fields the server sends to it in order to improve the query speed. This
customization is available for top-level fields of most of the
[resources](#resources). To choose the fields, the client should pass
`?fields=field1,field2,...` suffix to the query. This works regardless of the
request type (`GET`, `PUT` etc.).

For example, to list items while getting only their IDs and tags, the client
should send a `GET` query like this:

```
GET /items/?fields=id,tags
```

## Versioning

To prevent problems with concurrent resource modification, Pinako
implements optimistic locks using resource versions. Each modifiable resource
has its `version` returned to the client with `GET` requests. At the same time,
each `PUT` and `DELETE` request sent by the client must present the same
`version` field to the server with value as it was given in `GET`.

For example, given `GET /item/1`, the server responds like this:

```
{
    ...,
    "version": 2
}
```

This means the client must then send `{"version": 2}` back too. If the client
fails to do so, the server will reject the request notifying about missing
parameter. If someone has edited the item in the mean time, the server will
reject the request as well, in which case the client is encouraged to notify
the user about the situation.


## Webhooks

System administrators can choose to configure webhooks to track events.
Webhook URIs can be configured in `config.yaml` (See `config.yaml.dist` for
example). Upon any event, the API will send a `POST` request to the listed
URIs with a [snapshot resource](#snapshot) as the message body, in JSON
format.


# API reference

Depending on the deployment, the URLs might be relative to some base path such
as `/api/`. Values denoted with diamond braces (`<like this>`) signify variable
data.

## Listing tag categories
- **Request**

    `GET /tag-categories`

- **Output**

    An [unpaged search result](#unpaged-search-result), for which `<resource>`
    is a [tag category resource](#tag-category).

- **Errors**

    - privileges are too low

- **Description**

    Lists all tag categories. Doesn't use paging.

## Creating tag category
- **Request**

    `POST /tag-categories`

- **Input**

    ```json5
    {
        "name":  <name>,
        "color": <color>,
        "order": <order>
    }
    ```

- **Output**

    A [tag category resource](#tag-category).

- **Errors**

    - the name is used by an existing tag category (names are case insensitive)
    - the name is invalid or missing
    - the color is invalid or missing
    - privileges are too low

- **Description**

    Creates a new tag category using specified parameters. Name must match
    `tag_category_name_regex` from server's configuration. First category
    created becomes the default category.

## Updating tag category
- **Request**

    `PUT /tag-category/<name>`

- **Input**

    ```json5
    {
        "version": <version>,
        "name":    <name>,    // optional
        "color":   <color>,   // optional
        "order":   <order>    // optional
    }
    ```

- **Output**

    A [tag category resource](#tag-category).

- **Errors**

    - the version is outdated
    - the tag category does not exist
    - the name is used by an existing tag category (names are case insensitive)
    - the name is invalid
    - the color is invalid
    - privileges are too low

- **Description**

    Updates an existing tag category using specified parameters. Name must
    match `tag_category_name_regex` from server's configuration. All fields
    except the [`version`](#versioning) are optional - update concerns only
    provided fields.

## Getting tag category
- **Request**

    `GET /tag-category/<name>`

- **Output**

    A [tag category resource](#tag-category).

- **Errors**

    - the tag category does not exist
    - privileges are too low

- **Description**

    Retrieves information about an existing tag category.

## Deleting tag category
- **Request**

    `DELETE /tag-category/<name>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the tag category does not exist
    - the tag category is used by some tags
    - the tag category is the last tag category available
    - privileges are too low

- **Description**

    Deletes existing tag category. The tag category to be deleted must have no
    usages.

## Setting default tag category
- **Request**

    `PUT /tag-category/<name>/default`

- **Input**

    ```json5
    {}
    ```

- **Output**

    A [tag category resource](#tag-category).

- **Errors**

    - the tag category does not exist
    - privileges are too low

- **Description**

    Sets given tag category as default. All new tags created manually or
    automatically will have this category.

## Listing tags
- **Request**

    `GET /tags/?offset=<initial-pos>&limit=<page-size>&query=<query>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [tag resource](#tag).

- **Errors**

    - privileges are too low

- **Description**

    Searches for tags.

    **Anonymous tokens**

    Same as `name` token.

    **Named tokens**

    | `<key>`             | Description                               |
    | ------------------- | ----------------------------------------- |
    | `name`              | having given name (accepts wildcards)     |
    | `type`              | of given type: `artist`, `series`, `character` (or `char`), `general` or `meta` |
    | `category`          | having given category (accepts wildcards) |
    | `creation-date`     | created at given date                     |
    | `creation-time`     | alias of `creation-date`                  |
    | `last-edit-date`    | edited at given date                      |
    | `last-edit-time`    | alias of `last-edit-date`                 |
    | `edit-date`         | alias of `last-edit-date`                 |
    | `edit-time`         | alias of `last-edit-date`                 |
    | `usages`            | used in given number of items             |
    | `usage-count`       | alias of `usages`                         |
    | `item-count`        | alias of `usages`                         |
    | `suggestion-count`  | with given number of suggestions          |
    | `implication-count` | with given number of implications         |

    **Sort style tokens**

    | `<value>`           | Description                  |
    | ------------------- | ---------------------------- |
    | `random`            | as random as it can get      |
    | `name`              | A to Z                       |
    | `type`              | type (A to Z)                |
    | `category`          | category (A to Z)            |
    | `creation-date`     | recently created first       |
    | `creation-time`     | alias of `creation-date`     |
    | `last-edit-date`    | recently edited first        |
    | `last-edit-time`    | alias of `creation-time`     |
    | `edit-date`         | alias of `creation-time`     |
    | `edit-time`         | alias of `creation-time`     |
    | `usages`            | used in most items first     |
    | `usage-count`       | alias of `usages`            |
    | `item-count`        | alias of `usages`            |
    | `suggestion-count`  | with most suggestions first  |
    | `implication-count` | with most implications first |

    **Special tokens**

    None.

## Suggesting tags
- **Request**

    `GET /tag-suggestions/?q=<text>&type=<type>&literal=<0-or-1>&offset=<initial-pos>&limit=<page-size>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [tag resource](#tag) with one more field,
    `matchedName`: the name or alias that matched. `query` holds `<text>`.

- **Errors**

    - privileges are too low (needs `tags:list`)
    - `type` is not a known tag type

- **Description**

    Finds tags for find boxes and autocomplete, forgiving missing letters and
    typos. `<text>` is plain text, not search syntax; spaces count as
    underscores, and an `artist:` style prefix works like `type`, unless
    `literal` is `1`: then the prefix is part of the text. `type` is
    optional: `artist`, `series`, `character` (or `char`), `general` or
    `meta`. `limit` is at most 100.

    Names and aliases are matched case-insensitively. Each tag appears once,
    under its best match, ranked in these tiers:

    1. the name is the text
    2. the name starts with the text
    3. a word in the name starts with the text (words split on `_`, `-`,
       space and `(`)
    4. the text appears anywhere in the name
    5. the text's letters appear in order (2+ characters)
    6. typo match by trigram similarity (3+ characters; PostgreSQL `pg_trgm`)

    Inside a tier, tags used in more items come first (typo matches: most
    similar first).

## Creating tag
- **Request**

    `POST /tags`

- **Input**

    ```json5
    {
        "names":        [<name1>, <name2>, ...],
        "type":         <type>,                  // optional, default "general"
        "category":     <category>,              // optional, general tags only
        "description":  <description>,           // optional
        "links":        [<url1>, <url2>, ...],   // optional
        "implications": [<name1>, <name2>, ...], // optional
        "suggestions":  [<name1>, <name2>, ...]  // optional
    }
    ```

- **Output**

    A [tag resource](#tag).

- **Errors**

    - any name is used by an existing tag (names are case insensitive)
    - any name, implication or is invalid
    - type is invalid
    - category is invalid, or given for a tag that isn't General
    - no name was specified
    - a link is not an `http://` or `https://` address, is repeated, or there
      are more than 50 links
    - implications or suggestions contain any item from names (e.g. there's a
      shallow cyclic dependency)
    - privileges are too low

- **Description**

    Creates a new tag using specified parameters. Names, suggestions and
    implications must match `tag_name_regex` from server's configuration.
    The type is one of the built-in [tag types](#tag). Only General tags have a
    category; it must exist and is the same as `name` field within
    [`<tag-category>` resource](#tag-category), and defaults to the default
    category. Suggestions and implications are optional. If specified implied
    tags or suggested tags do not exist yet, they will be automatically
    created. Tags created automatically have no implications, no suggestions
    and one name; a name prefixed with `artist:`, `series:`, `char:`
    (or `character:`), `meta:` or `general:` creates a tag of that type (the
    prefix is not part of the name), anything else creates a General tag in
    the default category.

## Updating tag
- **Request**

    `PUT /tag/<name>`

- **Input**

    ```json5
    {
        "version":      <version>,
        "names":        [<name1>, <name2>, ...], // optional
        "type":         <type>,                  // optional
        "category":     <category>,              // optional, general tags only
        "description":  <description>,           // optional
        "links":        [<url1>, <url2>, ...],   // optional
        "implications": [<name1>, <name2>, ...], // optional
        "suggestions":  [<name1>, <name2>, ...]  // optional
    }
    ```

- **Output**

    A [tag resource](#tag).

- **Errors**

    - the version is outdated
    - the tag does not exist
    - any name is used by an existing tag (names are case insensitive)
    - any name, implication or suggestion name is invalid
    - category is invalid
    - a link is not an `http://` or `https://` address, is repeated, or there
      are more than 50 links
    - implications or suggestions contain any item from names (e.g. there's a
      shallow cyclic dependency)
    - privileges are too low

- **Description**

    Updates an existing tag using specified parameters. Names, suggestions and
    implications must match `tag_name_regex` from server's configuration.
    Category must exist and is the same as `name` field within
    [`<tag-category>` resource](#tag-category). If specified implied tags or
    suggested tags do not exist yet, they will be automatically created. Tags
    created automatically have no implications, no suggestions, one name and
    their category is set to the first tag category found. All fields except
    the [`version`](#versioning) are optional - update concerns only provided
    fields.

## Getting tag
- **Request**

    `GET /tag/<name>`

- **Output**

    A [tag resource](#tag).

- **Errors**

    - the tag does not exist
    - privileges are too low

- **Description**

    Retrieves information about an existing tag.

## Deleting tag
- **Request**

    `DELETE /tag/<name>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the tag does not exist
    - privileges are too low

- **Description**

    Deletes existing tag. The tag to be deleted must have no usages.

## Merging tags
- **Request**

    `POST /tag-merge/`

- **Input**

    ```json5
    {
        "removeVersion":  <source-tag-version>,
        "remove":         <source-tag-name>,
        "mergeToVersion": <target-tag-version>,
        "mergeTo":        <target-tag-name>
    }
    ```

- **Output**

    A [tag resource](#tag) containing the merged tag.

- **Errors**

    - the version of either tag is outdated
    - the source or target tag does not exist
    - the source tag is the same as the target tag
    - privileges are too low

- **Description**

    Removes source tag and merges all of its usages, suggestions,
    implications, links and folder auto-tags to the target tag. The source
    tag's name and aliases become aliases of the target tag, after the ones it
    already has. Other tag properties such as type, category and description
    do not get transferred and are discarded.

## Listing tag siblings
- **Request**

    `GET /tag-siblings/<name>`

- **Output**

    ```json5
    {
        "results": [
            {
                "tag": <tag>,
                "occurrences": <occurrence-count>
            },
            {
                "tag": <tag>,
                "occurrences": <occurrence-count>
            }
        ]
    }
    ```
    ...where `<tag>` is a [tag resource](#tag).

- **Errors**

    - privileges are too low

- **Description**

    Lists siblings of given tag, e.g. tags that were used in the same items as
    the given tag. `occurrences` field signifies how many times a given sibling
    appears with given tag. Results are sorted by occurrences count and the
    list is truncated to the first 50 elements. Doesn't use paging.

## Listing items
- **Request**

    `GET /items/?offset=<initial-pos>&limit=<page-size>&query=<query>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [item resource](#item).

- **Errors**

    - privileges are too low

- **Description**

    Searches for items.

    **Anonymous tokens**

    Same as `tag` token.

    **Named tokens**

    | `<key>`              | Description                                                                                                                             |
    | -------------------- | ----------------------------------------------------------                                                                              |
    | `id`                 | having given item number                                                                                                                |
    | `tag`                | having given tag (accepts wildcards)                                                                                                    |
    | `artist`             | having given Artist tag (accepts wildcards); likewise `series`, `character` (or `char`), `general` and `meta`                           |
    | `artist-count`       | having given number of Artist tags; likewise `series-count`, `character-count` (or `char-count`), `general-count` and `meta-count`      |
    | `name`               | name containing given text (accepts wildcards)                                                                                          |
    | `description`        | description containing given text (accepts wildcards)                                                                                   |
    | `desc`               | alias of `description`                                                                                                                  |
    | `source`             | having a source containing given text (accepts wildcards)                                                                               |
    | `site`               | having a source from given site, as listed by [listing source sites](#listing-source-sites) (`other` for sources that aren't links)     |
    | `source-count`       | having given number of sources (`source-count:0` for none)                                                                              |
    | `folder`             | filed in folder with given id                                                                                                           |
    | `folder-tree`        | filed in folder with given id or in any of its subfolders                                                                               |
    | `folder-count`       | filed in given number of folders (`folder-count:0` for unfiled)                                                                         |
    | `uploader`           | uploaded by given user (accepts wildcards)                                                                                              |
    | `upload`             | alias of upload                                                                                                                         |
    | `submit`             | alias of upload                                                                                                                         |
    | `tag-count`          | having given number of tags                                                                                                             |
    | `note-count`         | having given number of annotations                                                                                                      |
    | `note-text`          | having given note text (accepts wildcards)                                                                                              |
    | `text`               | every word in the name (allowing a typo: one wrong, missing, extra or swapped letter in words of 4 to 7 letters, two in longer ones; the name is split into words at anything but letters and digits), the description or a note. Not case-sensitive; wildcards and commas are plain text. Each `text:` token is one word; several must all match. |
    | `type`               | given type of items. `<value>` can be either `image`, `animation` (or `animated` or `anim`).                                         |
    | `ext`                | in given file format, detected from the content: `jpg` (or `jpeg`), `png`, `gif`, `webp`, `avif`, `bmp`, `heic` or `heif`               |
    | `extension`          | alias of `ext`                                                                                                                          |
    | `content-checksum`   | having given SHA1 checksum                                                                                                              |
    | `file-size`          | having given file size (in bytes)                                                                                                       |
    | `image-width`        | having given image width (where applicable)                                                                                             |
    | `image-height`       | having given image height (where applicable)                                                                                            |
    | `image-area`         | having given number of pixels (image width * image height)                                                                              |
    | `image-aspect-ratio` | having given aspect ratio (image width / image height)                                                                                  |
    | `image-ar`           | alias of `image-aspect-ratio`                                                                                                           |
    | `width`              | alias of `image-width`                                                                                                                  |
    | `height`             | alias of `image-height`                                                                                                                 |
    | `area`               | alias of `image-area`                                                                                                                   |
    | `ar`                 | alias of `image-aspect-ratio`                                                                                                           |
    | `aspect-ratio`       | alias of `image-aspect-ratio`                                                                                                           |
    | `color`              | having a dominant colour close to `<value>`: a hex code (`3b6fe0`, `#3b6fe0`, `36f`) or a name (`red`, `orange`, `yellow`, `green`, `teal`, `cyan`, `blue`, `purple`, `pink`, `brown`, `beige`, `black`, `gray`, `white`), optionally followed by `~<tolerance>` (CIE76 delta E, 1 to 100, default 20), e.g. `color:3b6fe0~30`. The colour must cover at least 3% of the image. Comma-separated colours match any of them; several `color:` tokens must all match. |
    | `colour`             | alias of `color`                                                                                                                        |
    | `creation-date`      | posted at given date                                                                                                                    |
    | `creation-time`      | alias of `creation-date`                                                                                                                |
    | `date`               | alias of `creation-date`                                                                                                                |
    | `time`               | alias of `creation-date`                                                                                                                |
    | `last-edit-date`     | edited at given date                                                                                                                    |
    | `last-edit-time`     | alias of `last-edit-date`                                                                                                               |
    | `edit-date`          | alias of `last-edit-date`                                                                                                               |
    | `edit-time`          | alias of `last-edit-date`                                                                                                               |

    **Sort style tokens**

    | `<value>`        | Description                                      |
    | ---------------- | ------------------------------------------------ |
    | `random`         | as random as it can get                          |
    | `id`             | highest to lowest item number                    |
    | `name`           | by name, A to Z; items without a name last       |
    | `extension`      | by file extension, A to Z                        |
    | `ext`            | alias of `extension`                             |
    | `color`          | closest to the first `color:` filter first       |
    | `colour`         | alias of `color`                                 |
    | `relevance`      | best `text:` match first: name, then name with a typo, then description or note; needs a `text:` filter |
    | `trashed-date`   | most recently trashed first                      |
    | `trashed-time`   | alias of `trashed-date`                          |
    | `tag-count`      | with most tags                                   |
    | `note-count`     | with most annotations                            |
    | `file-size`      | largest files first                              |
    | `image-width`    | widest images first                              |
    | `image-height`   | tallest images first                             |
    | `image-area`     | largest images first                             |
    | `width`          | alias of `image-width`                           |
    | `height`         | alias of `image-height`                          |
    | `area`           | alias of `image-area`                            |
    | `creation-date`  | newest to oldest (pretty much same as id)        |
    | `creation-time`  | alias of `creation-date`                         |
    | `date`           | alias of `creation-date`                         |
    | `time`           | alias of `creation-date`                         |
    | `last-edit-date` | like creation-date, only looks at last edit time |
    | `last-edit-time` | alias of `last-edit-date`                        |
    | `edit-date`      | alias of `last-edit-date`                        |
    | `edit-time`      | alias of `last-edit-date`                        |

    **Special tokens**

    | `<value>`    | Description                                                   |
    | ------------ | ------------------------------------------------------------- |
    | `inbox`      | items in the Inbox (new and not filed into a folder yet)      |
    | `unconfirmed`| items with auto tags that still need review                   |
    | `trash`      | items in the Trash; they're hidden from every other search    |

## Summing up items
- **Request**

    `POST /items/summary`

- **Input**

    ```json5
    {
        "query": <query>    // optional, a search query; empty means all items
    }
    ```

- **Output**

    ```json5
    {
        "query":     <query>,
        "count":     <item-count>,
        "totalSize": <total-bytes>
    }
    ```

- **Errors**

    - the query is invalid
    - privileges are too low (`items:list`)

- **Description**

    Counts the items a search matches and adds up their file sizes,
    without listing them. The query works as in
    [listing items](#listing-items); sort tokens are ignored, and items in
    the Trash only count with `special:trash`.

    **Selected items.** With `{"items": [<id>, ...]}` instead of a query,
    it sums up exactly those items (in the Trash or not), at most
    `downloads.max_zip_items` of them, and says what they have in common:

    ```json5
    {
        "items":     [<id>, ...],
        "count":     <item-count>,
        "totalSize": <total-bytes>,
        "types":     {"png": 5, "jpg": 2},  // file types, most common first
        "animated":  <count>,
        "inbox":     <count>,               // how many are in the Inbox
        "trashed":   <count>,
        "firstTime": <date>,                // earliest and latest added
        "lastTime":  <date>,
        "tags": [                           // every tag on any of them
            {
                "names": [...], "type": ..., "category": ..., "usages": ...,
                "count": <items-with-it>,
                "unconfirmed": <items-where-it-is-an-unconfirmed-auto-tag>
            }
        ],
        "folders": [{<micro-folder>, "count": <items-in-it>}]
    }
    ```

    Errors: an item doesn't exist, or there are too many items.

## Listing source sites
- **Request**

    `GET /item-sources/sites`

- **Output**

    ```json5
    {
        "results": [
            {"site": "pixiv",       "name": "Pixiv",       "count": 1204},
            {"site": "i.imgur.com", "name": "i.imgur.com", "count": 41},
            {"site": "other",       "name": "Other",       "count": 25}
        ]
    }
    ```

- **Errors**

    - privileges are too low (`items:list`)

- **Description**

    Lists the sites the library's sources come from, with how many items
    have at least one source from each, most first. Items in the Trash don't
    count. `site` is the value for the `site:` search token.

    Known sites group their addresses: `pixiv` covers pixiv.net, pixiv.me
    and i.pximg.net, and `x` covers x.com, twitter.com and twimg.com. Any
    other link counts under its host, without `www.` or `m.`. Sources that
    aren't links count under `other`.

## Editing tags of many items
- **Request**

    `POST /items/bulk`

- **Input**

    ```json5
    {
        "items":      [<id>, ...],
        "addTags":    [<tag-name>, ...],  // optional
        "removeTags": [<tag-name>, ...]   // optional; any of a tag's names
    }
    ```

- **Output**

    ```json5
    {
        "changed": [<id>, ...]  // the items whose tags changed
    }
    ```

- **Errors**

    - an item doesn't exist, or there are more than
      `downloads.max_zip_items` items
    - privileges are too low (`items:edit:tags`, and `tags:create` when a
      new tag is needed)

- **Description**

    Adds and removes tags on all the items in one transaction, without a
    version check. Tags that the added ones imply are added too, unless they
    are in `removeTags`. Items whose tags don't change are left alone; the others
    get a new version, a snapshot and a new last edit time. Removing an auto
    tag remembers it as rejected, as when editing one item. Tag names are taken
    as they are: an `artist:` style prefix is part of the name.

## Creating item
- **Request**

    `POST /items/`

- **Input**

    ```json5
    {
        "tags":        [<tag1>, <tag2>, <tag3>],
        "name":        <file-name>,                 // optional
        "sources":     [<source1>, <source2>],      // optional
        "description": <description>,               // optional
        "notes":       [<note1>, <note2>, <note3>], // optional
        "folders":     [<folder1>, <folder2>],      // optional, folder ids
        "autotag":     <bool>,                      // optional, default false
        "saucenao":    <bool>                       // optional, default true
    }
    ```

- **Files**

    - `content` - the content of the item.
    - `thumbnail` - the content of custom thumbnail (optional).

- **Output**

    A [item resource](#item).

- **Errors**

    - tags have invalid names
    - notes are invalid
    - privileges are too low

- **Description**

    Creates a new item. If specified tags do not exist yet, they will be
    automatically created. Tags created automatically have no implications, no
    suggestions, one name and their category is set to the first tag category
    found. Only images (including
    animated GIF and WebP) are accepted. Sending empty `thumbnail` will cause
    the item to use default thumbnail. The authenticated user is recorded as
    the uploader. New items land in the Inbox unless `folders` files them
    straight into one or more regular folders. Tag names can carry a type
    prefix such as `artist:name` (see [creating tag](#creating-tag)). For details on how to pass `content` and `thumbnail`, see
    [file uploads](#file-uploads). `autotag: true` queues
    [auto-tagging](#auto-tagging-an-item) of the new item (needs
    `items:autotag`); `saucenao: false` skips the SauceNAO step.
    When `contentToken` comes from [a URL import](#uploading-temporary-files-from-a-url),
    the imported tags that are still in `tags` are created with their type
    (and General category) and marked as coming from gallery-dl, `sources`
    and `description` default to the imported ones, and auto-tagging skips
    SauceNAO. `name` is the uploaded file's name: the item's
    [name](#item) becomes that name without its folders and image
    extension (`rem_winter.png` becomes `rem_winter`).

## Saving from the browser
- **Request**

    `POST /items/from-browser`

- **Input**

    ```json5
    {
        "page":         <page-url>,              // the page open in the browser
        "image":        <image-url>,             // optional, the image picked on it
        "link":         <link-url>,              // optional, the link around the image
        "first":        <number>,                // optional, default 1, see below
        "tags":         [<tag1>, <tag2>],        // optional
        "folders":      [<folder1>, <folder2>],  // optional, folder ids
        "force":        <bool>,                  // optional, default false
        "contentToken": <token>                  // optional, see below
    }
    ```

- **Output**

    ```json5
    {
        "job":          <id>,               // to follow the save, null when there's none
        "done":         <bool>,
        "found":        <number>,           // images found so far
        "checked":      <number>,           // how many of them were dealt with
        // the rest only when done:
        "items":        [<item>, <item>],   // the items it made
        "alreadySaved": [<item>, <item>],   // what the library had already
        "sameFile":     <bool>,             // one of those is the very same file
        "failed":       <number>,           // images that couldn't be saved
        "smallCopy":    <bool>,             // the image was saved as shown, see below
        "next":         <number>,           // the page has more: send again with this as first
        "stopped":      <bool>              // stopped when asked to
    }
    ```

    The items are [item resources](#item) with `id`, `name`, `thumbnailUrl`,
    `creationTime`, `folders`, `inbox`, `trashedTime` and `tagCount`.

- **Errors**

    - Pinako couldn't download it (`SiteFetchError`, with
      `canSendFromBrowser`)
    - `contentToken` has expired
    - privileges are too low (`items:create` and `uploads:create:from_url`;
      `tags:create` for new tags, `items:edit:folders` with `folders`)

- **Description**

    What the browser extension calls. Saving runs in the background: the
    answer comes after at most 5 seconds, and when `done` is false the
    extension [follows the save](#following-a-save-from-the-browser) with
    `job`. Items are saved one by one, so they show up in the library while
    the rest are still on their way, and a file that can't be saved doesn't
    stop the others (it counts in `failed`).

    Without `image`, Pinako saves the images
    [gallery-dl](#uploading-temporary-files-from-a-url) finds on `page`,
    with their tags, sources and description: `gallery_dl.max_files` of
    them from the start, or up to 200 from `first` when `first` is more
    than 1. When the page has more than that, `next` says where to go on.
    Pinako lists the page's images first, without downloading them, and
    downloads only those the library doesn't have yet: the same file by the
    MD5 the site gives, or (unless `force` is true) the same post, for posts
    with one image.

    With `image`, it saves the full-size file of the post that `image`
    shows: from `link` (the post a thumbnail on a list leads to) or from
    `page`, when gallery-dl knows them (the only file, or the one whose name
    on the site is part of the image's file name). Otherwise it downloads
    `image` itself, with `page` and `image` as its sources; `smallCopy` is
    true when gallery-dl knew `page` but couldn't tell which of its posts
    `image` is, so the saved file is likely a smaller copy.

    An image of a Pixiv artwork, at any size and on any page, is saved as its
    original, found from the artwork's number in its address. No Pixiv login
    is needed. If Pixiv doesn't give the original, `image` is saved as shown
    and `smallCopy` is true.

    When Pinako can't download it (the site needs a login, blocks servers,
    or the link expired), the answer is `SiteFetchError`. If
    `canSendFromBrowser` is true, the browser can download the image itself,
    [upload it](#uploading-temporary-file) and call this again with
    `contentToken`; the item then gets `page` and `image` as its sources.

    Before saving, Pinako looks for what the library already has, Trash
    included: an item with the same file, or, unless `force` is true, an
    item that has the post's page (for files gallery-dl found) or the
    image's address among its sources. For Pixiv, where an artwork can have
    many images, it is the original image's address: a smaller copy saved
    earlier doesn't count. Addresses are compared without
    `http(s)://`, `www.`, `m.` and a trailing `/`. Those land in
    `alreadySaved` instead of being saved again. With `image` and no
    `force`, the image's address and `link` are checked before anything is
    downloaded.
    The same file is never saved twice, even with `force`; `sameFile` says
    so.

    New items land in the Inbox, or in `folders`. `tags` are added to the
    imported ones. Auto-tagging follows the user's "Auto-tag after upload"
    choice on the Upload page (preference `pref.uploadAutotag`), skipping
    SauceNAO for files gallery-dl brought details for.

## Following a save from the browser
- **Request**

    `GET /items/from-browser/<job>`

- **Output**

    The same as [saving from the browser](#saving-from-the-browser).

- **Errors**

    - the save is unknown (Pinako restarted, or it was someone else's)
    - the save's own errors, once it ended with one

- **Description**

    How far a save from the browser got. Answers after at most 2 seconds,
    or as soon as the save is done. A finished save can be asked about for
    30 minutes.

## Stopping a save from the browser
- **Request**

    `DELETE /items/from-browser/<job>`

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the save is unknown (Pinako restarted, or it was someone else's)

- **Description**

    Asks a save to stop after the image it is working on. What it saved
    stays. Its answer then has `stopped` true, and for a page, `next` is the
    first image it didn't get to.

## Checking which addresses are saved
- **Request**

    `POST /items/saved`

- **Input**

    ```json5
    {
        "urls": [<url1>, <url2>]   // up to 200
    }
    ```

- **Output**

    ```json5
    {
        "saved": {<url1>: <item-id>}   // only the addresses that are saved
    }
    ```

- **Errors**

    - more than 200 addresses
    - privileges are too low (`items:list`)

- **Description**

    Which of these addresses an item has among its sources, compared as in
    [saving from the browser](#saving-from-the-browser), Trash included. The
    browser extension marks images on a page that are already saved.

## Updating item
- **Request**

    `PUT /item/<id>`

- **Input**

    ```json5
    {
        "version":     <version>,
        "tags":        [<tag1>, <tag2>, <tag3>],    // optional
        "name":        <name>,                      // optional, "" clears it
        "sources":     [<source1>, <source2>],      // optional
        "description": <description>,               // optional
        "notes":       [<note1>, <note2>, <note3>], // optional
        "folders":     [<folder1>, <folder2>],      // optional, folder ids
        "inbox":       <true-or-false>,             // optional
        "confirmTags": [<tag1>, <tag2>],            // optional
        "thumbnailCrop": <thumbnail-crop>,          // optional, or null
        "primaryColors": ["#rrggbb", "#rrggbb"]     // optional
    }
    ```

- **Files**

    - `content` - the content of the item (optional).
    - `thumbnail` - the content of custom thumbnail (optional).

- **Output**

    A [item resource](#item).

- **Errors**

    - the version is outdated
    - tags have invalid names
    - notes are invalid
    - the thumbnail crop is invalid
    - `primaryColors` lists a colour that isn't one of the item's colours
    - privileges are too low

- **Description**

    Updates existing item. If specified tags do not exist yet, they will be
    automatically created. Tags created automatically have no implications, no
    suggestions, one name and their category is set to the first tag category
    found. Names in `tags` and `confirmTags` are taken as they are: unlike when
    creating an item, an `artist:` style prefix is part of the name. Sending
    empty `thumbnail` will
    reset the item thumbnail to default; setting or resetting `thumbnail`
    also clears the crop. `thumbnailCrop` (needs `items:edit:thumbnail`)
    picks the square of the thumbnail that grid tiles show, as described
    under [item](#item); `null` goes back to the centre crop. It is applied
    after `thumbnail` when both are sent. `primaryColors` (needs
    `items:edit:colors`) sets exactly which of the item's colours are
    primary; `[]` clears them. Replacing `content` clears the crop
    unless the item has a custom thumbnail. For details how to pass `content` and
    `thumbnail`, see [file uploads](#file-uploads). `folders` sets exactly
    which regular folders the item is filed in; filing an item takes it out of
    the Inbox. `"inbox": false` is "Mark as filed". `confirmTags` marks
    unconfirmed auto tags as reviewed and kept; to reject one, leave it out of
    `tags`. `name` is set as given (needs `items:edit:name`; at most 200
    characters, no line breaks). All fields except the
    [`version`](#versioning) are optional - update concerns only provided
    fields.

## Getting item
- **Request**

    `GET /item/<id>`

- **Output**

    A [item resource](#item).

- **Errors**

    - the item does not exist
    - privileges are too low

- **Description**

    Retrieves information about an existing item.

## Getting around item
- **Request**

    `GET /item/<id>/around`

- **Output**

    ```json5
    {
        "prev":  <item-resource>,
        "next":  <item-resource>
    }
    ```

- **Errors**

    - the item does not exist
    - privileges are too low

- **Description**

    Retrieves information about items that are before or after an existing item.

## Deleting item
- **Request**

    `DELETE /item/<id>`

- **Input**

    ```json5
    {
        "version":   <version>,
        "permanent": <true-or-false> // optional
    }
    ```

- **Output**

    A [item resource](#item) of the trashed item, or `{}` when the item was
    deleted for good.

- **Errors**

    - the version is outdated
    - the item does not exist
    - privileges are too low

- **Description**

    Moves the item to the Trash (sets `trashedTime`). Trashed items are hidden
    from searches and folders, can be found with `special:trash` and
    [restored](#restoring-item-from-the-trash), and are deleted for good after
    `trash_days` days (30 by default). Deleting an item that is already in the
    Trash, or sending `"permanent": true`, deletes it for good. Its tags are
    kept.

## Merging items
- **Request**

    `POST /item-merge/`

- **Input**

    ```json5
    {
        "removeVersion":  <source-item-version>,
        "remove":         <source-item-id>,
        "mergeToVersion": <target-item-version>,
        "mergeTo":        <target-item-id>,
        "replaceContent": <true-or-false>
    }
    ```

- **Output**

    A [item resource](#item) containing the merged item.

- **Errors**

    - the version of either item is outdated
    - the source or target item does not exist
    - the source item is the same as the target item
    - privileges are too low

- **Description**

    Removes source item and merges all of its tags and
    folders to the target item. If `replaceContent` is set to true, content of the target
    item is replaced using the content of the source item; otherwise it remains
    unchanged. The target item also gets the sources it doesn't have yet, and
    leaves the Inbox if the source item was already filed. Other source item
    properties do not get transferred and are discarded.

## Restoring item from the Trash
- **Request**

    `POST /item/<id>/restore`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    A [item resource](#item).

- **Errors**

    - the version is outdated
    - the item does not exist
    - privileges are too low

- **Description**

    Takes an item back out of the Trash, into the folders it was in.

## Emptying the Trash
- **Request**

    `DELETE /trash`

- **Output**

    ```json5
    {
        "deleted": <number-of-items>
    }
    ```

- **Errors**

    - privileges are too low

- **Description**

    Deletes every item in the Trash for good.

## Reverse image search
- **Request**

    `POST /items/reverse-search`

- **Files**

    - `content` - the image to search for.

- **Output**

    An [image search result](#image-search-result).

- **Errors**

    - privileges are too low

- **Description**

    Retrieves items that look like the input image.

## Creating a link for reverse image search
- **Request**

    `POST /item/<id>/search-link`

- **Output**

    ```json5
    {
        "url": <url>
    }
    ```

- **Errors**

    - the item does not exist
    - privileges are too low (`items:view` and `items:reverse_search`)

- **Description**

    Creates a link to the item's image that works for a minute without
    signing in, so a reverse image search site can fetch it. For a drawing
    program's file it is the flattened image, if the file has one. Links also
    end when the server restarts.

## Exporting items as a zip
- **Request**

    `POST /items/zip`

- **Input**

    ```json5
    {
        "items":    [<id1>, <id2>, ...],  // either the items...
        "query":    <query>,              // ...or a search query
        "name":     <zip-name>            // optional, without ".zip"
    }
    ```

- **Output**

    ```json5
    {
        "token": <token>,
        "name":  <file-name>,    // e.g. "Comic.zip"
        "count": <item-count>,
        "size":  <total-bytes>
    }
    ```

- **Errors**

    - there are no items, or more than `downloads.max_zip_items`
    - the query is invalid
    - privileges are too low (`items:view`, and `items:list` for a query)

- **Description**

    Prepares a zip of the items, to be downloaded from
    `GET /items/zip/<token>` within an hour. Each file is named like a
    single download (see `downloadName` in [item](#item)), in the order of
    the list. A `query` is run like a search (`folder:12 sort:file-size`,
    filters, etc.).

## Downloading a zip export
- **Request**

    `GET /items/zip/<token>`

- **Output**

    The zip file (`application/zip`, sent as an attachment), streamed.
    Images are stored uncompressed, since they are compressed already.

- **Errors**

    - the token is unknown or has expired

- **Description**

    Takes the cookie from [opening file access](#opening-file-access) as well
    as an `Authorization` header, and needs no `Accept: application/json`, so
    a browser can follow it as a link.
    Items deleted after the export was prepared are left out.

## Finding duplicates
- **Request**

    `GET /duplicates/?level=<level>&offset=<offset>&limit=<limit>&rescan=<bool>&fields=<fields>`

- **Output**

    ```json5
    {
        "level":     "normal",
        "levels":    {"strict": 0.15, "normal": 0.3, "loose": 0.45},
        "scanned":   <number of items compared>,
        "dismissed": <number of pairs marked as not duplicates>,
        "offset":    <offset>,
        "limit":     <limit>,
        "total":     <number of pairs found>,
        "results": [
            {
                "distance": <0 to 1, lower is closer>,
                "items":    [<item>, <item>]  // lower ID first
            }
        ]
    }
    ```

    The items are [item resources](#item), and `fields` picks their fields.

- **Errors**

    - the level is not one of `strict`, `normal`, `loose` (default `normal`)
    - privileges are too low

- **Description**

    Scans the whole library with the similar-image signatures (the ones
    reverse image search uses) and lists lookalike pairs closer than the
    level's distance, closest first. Trashed items and pairs marked as not
    duplicates are left out. The scan is cached until the
    next write request; `rescan=true` scans again. `limit` is at most 100.

## Marking a pair as not duplicates
- **Request**

    `POST /duplicates/dismiss`

- **Input**

    ```json5
    {
        "ids": [<item-id>, <item-id>]
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - not exactly two different item IDs
    - either item does not exist
    - privileges are too low

- **Description**

    Remembers the pair so later duplicate scans skip it. The mark goes away
    when either item is deleted.

## Forgetting not-duplicates marks
- **Request**

    `DELETE /duplicates/dismissed`

- **Output**

    ```json5
    {
        "cleared": <number of pairs>
    }
    ```

- **Errors**

    - privileges are too low

- **Description**

    Forgets every pair marked as not duplicates.

## Auto-tagging an item
- **Request**

    `POST /item/<id>/autotag`, or `GET /item/<id>/autotag` for the status only

- **Input**

    ```json5
    {
        "steps": ["tagger", "saucenao"]  // optional, default both
    }
    ```

- **Output**

    ```json5
    {
        "jobs": [
            {
                "id":       <job-id>,
                "kind":     "autotag" | "saucenao",
                "status":   "queued" | "running",
                "ahead":    <jobs-of-this-kind-that-run-first>,
                "runAfter": <time-or-null>,       // e.g. waiting for quota
                "waiting":  <reason-or-null>      // "daily quota", "rate limit"
            }
        ]
    }
    ```

- **Description**

    Queues the WD tagger and, when SauceNAO is turned on in the config, a
    SauceNAO lookup. A job already waiting for the item is reused. The
    worker container runs them. Confident tags are added as normal tags,
    others as unconfirmed (`confirmed: false` on the item's tags). Tags they
    imply are added too, confirmed when the tag that implies them is. Tags
    someone removed from the item before, and those in `autotag.block`, are
    not added. The item resource's `autotag` field lists its waiting jobs.

## Auto-tagging items
- **Request**

    `POST /items/autotag`

- **Input**

    ```json5
    {
        "ids":   [<item-id>, ...],          // at most 1000
        "steps": ["tagger", "saucenao"]     // optional
    }
    ```

- **Output**

    ```json5
    {"items": <items-found>, "jobs": <jobs-queued>}
    ```

## Getting auto-tagging status
- **Request**

    `GET /autotag` (needs `jobs:list`)

- **Output**

    ```json5
    {
        "worker":      {"online": <bool>, "lastSeen": <time>, "tagger": {"state": "ready" | "downloading" | ..., ...}},
        "counts":      {"autotag": {"queued": 3, "failed": 1}, "saucenao": {...}},
        "needsReview": <items-with-unconfirmed-tags>,
        "doneToday":   <tagger-and-saucenao-jobs-finished-in-the-last-24-hours>,
        "saucenao":    {"enabled": <bool>, "dailyLimit": 100, "dailyUsed": 96,
                        "shortLimit": 4, "shortWindow": 30, "shortUsed": 2,
                        "nextSlot": <time-or-null>, "blockedUntil": <time-or-null>,
                        "lastError": <text-or-null>,
                        // the last test search of a new API key, or null
                        "keyCheck": {"checkedAt": <time>, "dailyRemaining": <count-or-null>}}
    }
    ```

## Listing jobs
- **Request**

    `GET /jobs?status=<status,...>&kind=<kind,...>&offset=<offset>&limit=<limit>`
    (needs `jobs:list`; status defaults to `queued,running`, kind to all of
    `autotag`, `saucenao`, `colors`, `import`, `thumbnail`, `disk_usage`).
    Without a kind, or with a kind other than `autotag`, `saucenao` and
    `import`, it also needs `maintenance:manage`.

- **Output**

    A paged list of jobs: `id`, `kind`, `status`, `item` (micro item),
    `payload`, `result`, `error`, `attempts`, `creationTime`, `runAfter`,
    `startTime`, `finishTime`.

## Retrying and cancelling jobs
- **Request**

    `POST /job/<id>/retry`, `DELETE /job/<id>`,
    `POST /jobs/retry-failed?kind=<kind,...>` (need `jobs:manage`)

- **Description**

    Retry puts a failed or cancelled job back in the queue; delete cancels a
    waiting job. Retrying a failed import moves its file back out of
    `failed/` first. The kind rule of [listing jobs](#listing-jobs) applies.

## Clearing failed jobs
- **Request**

    `DELETE /jobs/failed?kind=<kind,...>` (needs `jobs:manage`; the kind
    rule of [listing jobs](#listing-jobs) applies)

- **Output**

    ```json5
    {"cleared": <count>}
    ```

- **Description**

    Deletes failed jobs for good, so they stop showing anywhere.

## Getting import folder status
- **Request**

    `GET /import-folder` (needs `jobs:list`)

- **Output**

    ```json5
    {
        "workerOnline":  <bool>,
        "enabled":       <bool>,
        "path":          "/import",            // inside the worker container
        "error":         null | "disabled" | "missing" | <text>,
        "lastScan":      <time-or-null>,
        "settling":      ["sub/file.png", ...], // still being copied
        "settlingCount": <count>,
        "counts":        {"queued": 0, "running": 0, "failed": 2,
                          "doneToday": 37, "duplicatesToday": 3},
        "settings":      {"failedDir": "failed", "pollSeconds": 15,
                          "settleSeconds": 5, "user": "admin",
                          "similar": "import" | "fail", "autotag": <bool>,
                          "saucenao": <bool>}
    }
    ```

- **Description**

    The worker looks at the import folder every `poll_seconds` and queues
    an `import` job for each file whose size stopped changing. Import jobs
    have `payload: {"source": "folder", "path": "sub/file.png"}` and a
    `result` of `{"file", "item"}` (plus `similar: [{"item", "distance"}]`
    for lookalikes), `{"file", "duplicate": <item id>}` for a file that was
    already in the library, or `{"file", "failed": "failed/sub/file.png"}`.
    List them with `GET /jobs?kind=import`.

## Checking the import folder now
- **Request**

    `POST /import-folder/scan` (needs `jobs:manage`)

- **Description**

    Asks the worker to look at the folder on its next turn (within a few
    seconds) instead of waiting for `poll_seconds`.

## Listing folders
- **Request**

    `GET /folders`

- **Output**

    An [unpaged search result](#unpaged-search-result), for which `<resource>`
    is a [folder resource](#folder).

- **Errors**

    - privileges are too low

- **Description**

    Lists every folder as a flat list, top-level folders first, then by
    position. Build the tree from the `parent` fields.

## Creating folder
- **Request**

    `POST /folders`

- **Input**

    ```json5
    {
        "name":        <name>,
        "parent":      <parent-id>,    // optional
        "kind":        <kind>,         // optional, "folder" (default) or "smart"
        "query":       <query>,        // smart folders only
        "description": <description>,  // optional
        "sort":        <sort>,         // optional
        "icon":        <icon>,         // optional
        "color":       <color>,        // optional
        "position":    <position>      // optional, default: last
    }
    ```

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the name is empty or too long
    - the parent folder does not exist, or is a smart folder
    - the kind is invalid
    - a smart folder has no query, the query doesn't parse, or a regular
      folder was given a query
    - the sort is invalid
    - the icon or colour is invalid
    - privileges are too low

## Updating folder
- **Request**

    `PUT /folder/<id>`

- **Input**

    ```json5
    {
        "version":     <version>,
        "name":        <name>,         // optional
        "parent":      <parent-id>,    // optional, null for the top level
        "position":    <position>,     // optional
        "query":       <query>,        // optional, smart folders only
        "description": <description>,  // optional
        "sort":        <sort>,         // optional
        "icon":        <icon>,         // optional, null or "" for the default
        "color":       <color>,        // optional, null or "" for the default
        "coverItem":   <item-id>,      // optional, null to clear
        "autoTags":    [<tag1>, <tag2>] // optional, tag names, regular folders only
    }
    ```

- **Output**

    A [folder resource](#folder), plus

    ```json5
    {
        "taggedItems": <count>  // items that got new tags from this change
    }
    ```

- **Errors**

    - the version is outdated
    - the folder does not exist
    - the folder would move into itself or one of its subfolders
    - any field is invalid (as for creating)
    - `autoTags` given for a smart folder, or a tag name is invalid
    - privileges are too low

- **Description**

    The kind of a folder can't change after it's created.

    `autoTags` sets the folder's own auto-tags (needs
    `folders:edit:auto-tags`, and `tags:create` when a tag doesn't exist yet;
    missing tags are created). Saving them tags every item already in the
    folder and its subfolders with the folder's auto-tags and those of its
    parent folders. Moving a folder with `parent` does the same, so the
    items inside get the new parents' auto-tags. Tags are only ever added:
    removing an auto-tag, or an item from a folder, leaves items' tags alone.
    Tags implied by an auto-tag are added too. Each item that gets new tags
    has its version bumped and a history snapshot.

## Getting folder
- **Request**

    `GET /folder/<id>`

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the folder does not exist
    - privileges are too low

## Deleting folder
- **Request**

    `DELETE /folder/<id>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the folder does not exist
    - privileges are too low

- **Description**

    Deletes the folder and its subfolders. The items in them are kept.

## Listing folder items
- **Request**

    `GET /folder/<id>/items?offset=<initial-pos>&limit=<page-size>&query=<query>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [item resource](#item). Its `query` is the full query
    that was run.

- **Errors**

    - the folder does not exist
    - the query is invalid
    - privileges are too low

- **Description**

    A regular folder's items (in its default sort), or a smart folder's
    search results. The
    optional `query` narrows them down further and can override the sort.

## Adding items to folder
- **Request**

    `POST /folder/<id>/items`

- **Input**

    ```json5
    {
        "items": [<item-id>, ...]
    }
    ```

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the folder does not exist, or is a smart folder
    - any of the items does not exist
    - privileges are too low

- **Description**

    Files the items into the folder. Items already in it stay. Filing takes
    items out of the Inbox. Newly filed items get the folder's auto-tags and
    those of its parent folders (see [updating folder](#updating-folder)).
    Filing through [creating item](#creating-item) or
    [updating item](#updating-item) `folders` does the same.

## Removing items from folder
- **Request**

    `DELETE /folder/<id>/items`

- **Input**

    ```json5
    {
        "items": [<item-id>, ...]
    }
    ```

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the folder does not exist
    - any of the items does not exist
    - privileges are too low

## Filing boards into folder
- **Request**

    `POST /folder/<id>/boards`

- **Input**

    ```json5
    {
        "boards": [<board-id>, ...],
        "from":   <folder-id>         // optional
    }
    ```

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the folder (or the `from` folder) does not exist
    - the folder is a smart folder
    - any of the boards does not exist
    - privileges are too low (`boards:edit:folders`)

- **Description**

    Files the boards into a regular folder. A board can be in many folders;
    boards already in this one stay. With `from`, the boards also leave that
    folder in the same step, which moves them. Filing doesn't change the
    boards themselves: their `version` and `lastEditTime` stay.

## Removing boards from folder
- **Request**

    `DELETE /folder/<id>/boards`

- **Input**

    ```json5
    {
        "boards": [<board-id>, ...]
    }
    ```

- **Output**

    A [folder resource](#folder).

- **Errors**

    - the folder does not exist
    - any of the boards does not exist
    - privileges are too low (`boards:edit:folders`)

## Listing boards
- **Request**

    `GET /boards`

- **Output**

    An [unpaged search result](#unpaged-search-result), for which `<resource>`
    is a [board resource](#board) without its `doc` and `items`.

- **Errors**

    - privileges are too low

- **Description**

    Lists every board, most recently edited first.

## Creating board
- **Request**

    `POST /boards`

- **Input**

    ```json5
    {
        "name": <name>,  // optional, default: "Untitled board"
        "doc":  <doc>    // optional, default: an empty board
    }
    ```

- **Output**

    A [board resource](#board).

- **Errors**

    - the name is empty or too long
    - the board document is invalid
    - privileges are too low

## Getting board
- **Request**

    `GET /board/<id>`

- **Output**

    A [board resource](#board).

- **Errors**

    - the board does not exist
    - privileges are too low

## Updating board
- **Request**

    `PUT /board/<id>`

- **Input**

    ```json5
    {
        "version": <version>,
        "name":    <name>,  // optional
        "doc":     <doc>    // optional, replaces the whole document
    }
    ```

- **Output**

    A [board resource](#board).

- **Errors**

    - the version is outdated
    - the board does not exist
    - the name is empty or too long
    - the board document is invalid
    - privileges are too low

- **Description**

    The client saves a board by sending the whole document. When the version
    is outdated, someone else saved first; reload the board.

## Deleting board
- **Request**

    `DELETE /board/<id>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the board does not exist
    - privileges are too low

- **Description**

    Deletes the board and its preview. The items on it are kept.

## Duplicating board
- **Request**

    `POST /board/<id>/duplicate`

- **Output**

    A [board resource](#board) for the copy, named "<name> copy".

- **Errors**

    - the board does not exist
    - privileges are too low (needs `boards:view` and `boards:create`)

## Adding items to board
- **Request**

    `POST /board/<id>/items`

- **Input**

    ```json5
    {
        "items": [<item-id>, ...]
    }
    ```

- **Output**

    A [board resource](#board) without its `doc` and `items`, plus
    `"added": <number-of-items-placed>`.

- **Errors**

    - the board or an item does not exist
    - the board would have too many elements
    - privileges are too low

- **Description**

    Places items on the board without opening it. They go in rows to the
    right of what is on the board already (400 board units on their long
    side), in the order given. Items that are on the board already are
    skipped. The version only changes when something was added.

## Updating board preview
- **Request**

    `POST /board/<id>/preview`

- **Files**

    `preview`: a WebP image of at most 512 KB, drawn by the client.

- **Output**

    A [board resource](#board) without its `doc` and `items`.

- **Errors**

    - the board does not exist
    - the file is missing, too large or not a WebP image
    - privileges are too low

- **Description**

    Stores the picture shown on the board's card. It doesn't change the
    board's version or last edit time.

## Listing practice plans
- **Request**

    `GET /practice/plans`

- **Output**

    An [unpaged search result](#unpaged-search-result), for which `<resource>`
    is a [practice plan resource](#practice-plan).

- **Errors**

    - privileges are too low

- **Description**

    Lists the signed-in user's saved plans, by name. Plans are private: each
    user sees only their own.

## Creating practice plan
- **Request**

    `POST /practice/plans`

- **Input**

    ```json5
    {
        "name":  <name>,
        "steps": <steps>
    }
    ```

- **Output**

    A [practice plan resource](#practice-plan).

- **Errors**

    - the name is empty, too long or used by another of the user's plans
    - the steps are invalid
    - privileges are too low

## Getting practice plan
- **Request**

    `GET /practice/plan/<id>`

- **Output**

    A [practice plan resource](#practice-plan).

- **Errors**

    - the plan does not exist or belongs to another user
    - privileges are too low

## Updating practice plan
- **Request**

    `PUT /practice/plan/<id>`

- **Input**

    ```json5
    {
        "version": <version>,
        "name":    <name>,   // optional
        "steps":   <steps>   // optional
    }
    ```

- **Output**

    A [practice plan resource](#practice-plan).

- **Errors**

    - the version is outdated
    - the plan does not exist or belongs to another user
    - the name is empty, too long or used by another of the user's plans
    - the steps are invalid
    - privileges are too low

## Deleting practice plan
- **Request**

    `DELETE /practice/plan/<id>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the plan does not exist or belongs to another user
    - privileges are too low

## Listing practice sessions
- **Request**

    `GET /practice/sessions?offset=<initial-pos>&limit=<page-size>&from=<day>&to=<day>`

- **Output**

    A [paged search result](#paged-search-result), for which `<resource>` is a
    [practice session resource](#practice-session) with `settings` and
    `drawings` left out and only the first 5 `poses`, for thumbnails. Each also
    has `drawingCount` (poses with a drawing) and `pageCount` (sketchbook
    pages). Newest first.

- **Errors**

    - a date is not formatted like `2026-12-09`
    - privileges are too low

- **Description**

    Lists the signed-in user's past sessions. `from` and `to` (both optional,
    inclusive) keep only sessions whose `day` is in that range. Sessions are
    private: each user sees only their own.

## Creating practice session
- **Request**

    `POST /practice/sessions`

- **Input**

    ```json5
    {
        "startedAt": <started-at>,
        "utcOffset": <utc-offset>,
        "type":      <type>,
        "title":     <title>,
        "settings":  <settings>,
        "peeks":     <peeks>,      // optional, default 0
        "poses":     <poses>
    }
    ```

- **Output**

    A [practice session resource](#practice-session).

- **Errors**

    - the start time, offset, type, title, settings, peeks or poses are invalid
    - privileges are too low

- **Description**

    Saves a finished or stopped session with the poses that were drawn. The
    server adds up `drawnSeconds` and works out `day` from `startedAt` and
    `utcOffset`. `poses` is a list of 1 to 1000 objects
    `{"itemId": <id>, "seconds": <seconds>, "flipped": <bool>}`, in the order
    they were drawn. An item that doesn't exist (deleted while the session ran)
    is saved as a pose without an item. `settings` is stored as sent (an
    object of at most 16 KB) so the client can start the session again.

## Getting practice session
- **Request**

    `GET /practice/session/<id>`

- **Output**

    A [practice session resource](#practice-session).

- **Errors**

    - the session does not exist or belongs to another user
    - privileges are too low

## Deleting practice session
- **Request**

    `DELETE /practice/session/<id>`

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the session does not exist or belongs to another user
    - privileges are too low

- **Description**

    Deletes the session, its poses and its drawings. It no longer counts in
    the stats.

## Practice stats
- **Request**

    `GET /practice/stats?from=<day>&to=<day>&today=<day>`

- **Output**

    ```json5
    {
        "days":          [{"day": <day>, "sessions": <n>, "poses": <n>, "seconds": <n>}, ...],
        "sessions":      <n>,
        "poses":         <n>,
        "seconds":       <n>,
        "currentStreak": <days>,
        "longestStreak": <days>
    }
    ```

- **Errors**

    - a date is not formatted like `2026-12-09`
    - privileges are too low

- **Description**

    `days` lists the days from `from` to `to` (inclusive) with at least one
    session, oldest first; `sessions`, `poses` and `seconds` are the totals of
    that period. A streak is a run of consecutive days with at least one
    session, over the user's whole history, not only the period. The current
    streak ends today or yesterday (today isn't over yet, so it doesn't break
    it); `today` is the user's local date and defaults to today in UTC.

## Adding practice drawing
- **Request**

    `POST /practice/session/<id>/drawings`

- **Input**

    ```json5
    {
        "position": <position>   // optional
    }
    ```

- **Files**

    - `content` - the picture.

- **Output**

    A [practice drawing resource](#practice-drawing).

- **Errors**

    - the session does not exist or belongs to another user
    - the session has no pose at `position`
    - the picture is not a readable JPEG, PNG, WebP, HEIC or AVIF image, or is
      over 50 MB
    - the session already has 50 pages
    - privileges are too low

- **Description**

    Adds the user's drawing of the pose at `position`, replacing the one it
    has. Without `position` the picture is a sketchbook page of the whole
    session. The picture is turned upright, scaled down to at most 3000 px on
    its longer side and kept as WebP without its metadata; the sent file is not
    kept.

## Replacing practice drawing
- **Request**

    `PUT /practice/drawing/<id>`

- **Files**

    - `content` - the new picture.

- **Output**

    A [practice drawing resource](#practice-drawing).

- **Errors**

    - the drawing does not exist or belongs to another user
    - the picture is not valid (see
      [adding practice drawing](#adding-practice-drawing))
    - privileges are too low

## Rotating practice drawing
- **Request**

    `POST /practice/drawing/<id>/rotate`

- **Output**

    A [practice drawing resource](#practice-drawing).

- **Errors**

    - the drawing does not exist or belongs to another user
    - privileges are too low

- **Description**

    Turns the picture 90 degrees clockwise.

## Deleting practice drawing
- **Request**

    `DELETE /practice/drawing/<id>`

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the drawing does not exist or belongs to another user
    - privileges are too low

## Listing practice drawings of an item
- **Request**

    `GET /practice/drawings?item=<item-id>`

- **Output**

    ```json5
    {
        "results": [<practice-drawing>, ...]
    }
    ```

    Each is a [practice drawing resource](#practice-drawing) that also has
    `startedAt` and `utcOffset` of its session and `flipped` of its pose.

- **Errors**

    - privileges are too low

- **Description**

    Lists the signed-in user's drawings of poses of one item, oldest session
    first.

## Listing users
- **Request**

    `GET /users/?offset=<initial-pos>&limit=<page-size>&query=<query>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [user resource](#user).

- **Errors**

    - privileges are too low

- **Description**

    Searches for users.

    **Anonymous tokens**

    Same as `name` token.

    **Named tokens**

    | `<key>`           | Description                                     |
    | ----------------- | ----------------------------------------------- |
    | `name`            | having given name (accepts wildcards)           |
    | `rank`            | having given rank, e.g. `administrator`         |
    | `creation-date`   | registered at given date                        |
    | `creation-time`   | alias of `creation-date`                        |
    | `last-login-date` | whose most recent login date matches given date |
    | `last-login-time` | alias of `last-login-date`                      |
    | `login-date`      | alias of `last-login-date`                      |
    | `login-time`      | alias of `last-login-date`                      |

    **Sort style tokens**

    | `<value>`         | Description                |
    | ----------------- | -------------------------- |
    | `random`          | as random as it can get    |
    | `name`            | A to Z                     |
    | `creation-date`   | newest to oldest           |
    | `creation-time`   | alias of `creation-date`   |
    | `last-login-date` | recently active first      |
    | `last-login-time` | alias of `last-login-date` |
    | `login-date`      | alias of `last-login-date` |
    | `login-time`      | alias of `last-login-date` |

    **Special tokens**

    None.

## Creating user
- **Request**

    `POST /users`

- **Input**

    ```json5
    {
        "name":        <user-name>,
        "password":    <user-password>,
        "email":       <email>,         // optional
        "rank":        <rank>,          // optional
        "avatarStyle": <avatar-style>   // optional
    }
    ```

- **Files**

    - `avatar` - the content of the new avatar (optional).

- **Output**

    A [user resource](#user).

- **Errors**

    - a user with such name already exists (names are case insensitive)
    - either user name, password, email or rank are invalid
    - the user is trying to update their or someone else's rank to higher than
      their own
    - avatar is missing for manual avatar style
    - privileges are too low (`users:create:any`)
    - nobody is signed in, and registration is closed or `rank` was given

- **Description**

    Creates a new user using specified parameters. Names and passwords must
    match `user_name_regex` and `password_regex` from server's configuration,
    respectively. Email address, rank and avatar fields are optional. Avatar
    style can be either `gravatar` or `manual`. `manual` avatar style requires
    client to pass also `avatar` file - see [file uploads](#file-uploads) for
    details. If the rank is empty and the user happens to be the first user
    ever created, become an administrator, whereas subsequent users will be
    given the rank indicated by `default_rank` in the server's configuration.

    Without signing in, this works for the first user, and after that only
    when `registration` is on in the server's configuration.

## Updating user
- **Request**

    `PUT /user/<name>`

- **Input**

    ```json5
    {
        "version":         <version>,
        "name":            <user-name>,     // optional
        "password":        <user-password>, // optional
        "currentPassword": <user-password>, // for your own password or email
        "email":           <email>,         // optional
        "rank":        <rank>,          // optional
        "avatarStyle": <avatar-style>   // optional
    }
    ```

- **Files**

    - `avatar` - the content of the new avatar (optional).

- **Output**

    A [user resource](#user).

- **Errors**

    - the version is outdated
    - the user does not exist
    - a user with new name already exists (names are case insensitive)
    - either user name, password, email or rank are invalid
    - the user is trying to update their or someone else's rank to higher than
      their own
    - avatar is missing for manual avatar style
    - privileges are too low

- **Description**

    Updates an existing user using specified parameters. Names and passwords
    must match `user_name_regex` and `password_regex` from server's
    configuration, respectively. All fields are optional - update concerns only
    provided fields. To update last login time, see
    [authentication](#authentication). Avatar style can be either `gravatar` or
    `manual`. `manual` avatar style requires client to pass also `avatar`
    file - see [file uploads](#file-uploads) for details. All fields except the
    [`version`](#versioning) are optional - update concerns only provided
    fields. A new password signs the user out on every other device: all
    their tokens are deleted except the one making the request (all of them
    when someone else changes it). Nobody can change the password of, or
    delete, a user ranked above them.

## Getting user
- **Request**

    `GET /user/<name>`

- **Output**

    A [user resource](#user).

- **Errors**

    - the user does not exist
    - privileges are too low

- **Description**

    Retrieves information about an existing user.

## Deleting user
- **Request**

    `DELETE /user/<name>`

- **Input**

    ```json5
    {
        "version":  <version>,
        "password": <user-password> // when deleting yourself
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the version is outdated
    - the user does not exist
    - deleting yourself without your right `password`
    - the user is the only administrator
    - privileges are too low

- **Description**

    Deletes existing user. Their sign-ins and drawing practice history go
    with them; items they uploaded stay, with no uploader.

## Getting user preferences
- **Request**

    `GET /user-preferences` (needs `users:edit:self:preferences`)

- **Output**

    An object with the signed-in user's preferences, e.g.
    `{"theme": "light", "pref.layout": "grid"}`.

- **Description**

    Preferences the web client keeps on the account so they follow the
    user to every device. The values are opaque JSON to the server. Only
    the signed-in user's own preferences can be read; they are not part of
    the user resource.

    The client keeps the user's keyboard shortcuts under `shortcuts`: only
    the actions the user changed, each mapped to a key such as
    `"Shift+KeyR"` (modifiers `Ctrl`, `Alt`, `Shift`, then the physical
    key's `KeyboardEvent.code`) or to `null` for no key, e.g.
    `{"shortcuts": {"item.rotate": "KeyG", "item.grayscale": null}}`.

## Changing user preferences
- **Request**

    `PATCH /user-preferences` (needs `users:edit:self:preferences`)

- **Input**

    ```json5
    {
        "<key>": <new value, or null to remove the key>,
        ...
    }
    ```

- **Output**

    The whole preferences object after the change.

- **Errors**

    - a key is empty or longer than 100 characters
    - more than 200 keys, or more than 64 KB in all
    - privileges are too low

- **Description**

    The given keys are merged into what is saved; keys not given stay as
    they are, so two devices changing different keys don't overwrite each
    other. There is no `version` check.

## Listing user tokens
- **Request**

    `GET /user-tokens/<user_name>`

- **Output**

    An [unpaged search result resource](#unpaged-search-result), for which
    `<resource>` is a [user token resource](#user-token).

- **Errors**

    - privileges are too low

- **Description**

    Searches for user tokens for the given user.

## Creating user token
- **Request**

    `POST /user-token/<user_name>`

- **Input**

    ```json5
    {
        "enabled":        <enabled>,        // optional
        "note":           <note>,           // optional
        "expirationTime": <expiration-time> // optional
    }
    ```

- **Output**

    A [user token resource](#user-token).

- **Errors**

    - privileges are too low

- **Description**

    Creates a new user token that can be used for authentication of API
    endpoints instead of a password.

## Updating user token
- **Request**

    `PUT /user-token/<user_name>/<token>`

- **Input**

    ```json5
    {
        "version":        <version>,
        "enabled":        <enabled>,        // optional
        "note":           <note>,           // optional
        "expirationTime": <expiration-time> // optional
    }
    ```

- **Output**

    A [user token resource](#user-token).

- **Errors**

    - the version is outdated
    - the user token does not exist
    - privileges are too low

- **Description**

    Updates an existing user token using specified parameters. All fields
    except the [`version`](#versioning) are optional - update concerns only
    provided fields.

## Deleting user token
- **Request**

    `DELETE /user-token/<user_name>/<token>`

- **Input**

    ```json5
    {
        "version": <version>
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the token does not exist
    - privileges are too low

- **Description**

    Deletes existing user token.

## Deleting user tokens
- **Request**

    `DELETE /user-tokens/<user_name>?except-current=<true|false>`

- **Output**

    ```json5
    {
        "deleted": <how many tokens were deleted>
    }
    ```

- **Errors**

    - the user does not exist
    - privileges are too low (`user_tokens:delete:self` or `:any`)

- **Description**

    Signs a user out everywhere: deletes all their tokens, or with
    `except-current=true` all but the one the request was made with ("Sign
    out all other devices").

## Opening file access
- **Request**

    `POST /file-access`

- **Input**

    ```json5
    {
        "remember": <bool>  // optional, default false
    }
    ```

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the request was authenticated with a password instead of a user token

- **Description**

    Sets the `pinako_files` cookie, which lets this browser load
    [image files](#image-files) and zip exports for as long as the user token
    used for the request works. No other request accepts the cookie. With
    `remember` it lasts for a year, otherwise until the browser closes.

## Closing file access
- **Request**

    `DELETE /file-access`

- **Output**

    ```json5
    {}
    ```

- **Description**

    Removes the cookie. Needs no authentication.

## Checking file access
- **Request**

    `GET /file-access`

- **Output**

    ```json5
    {}
    ```

- **Errors**

    - the file may not be opened

- **Description**

    Asked by the web server before it serves a file from `/data/`. It accepts
    the cookie, the `Authorization` header, or a signed link, whose parts come
    in the `X-File-Path`, `X-File-Expires` and `X-File-Signature` headers.

## Password reset - step 1: mail request
- **Request**

    `POST /password-reset`

- **Input**

    ```json5
    {"user": <name-or-email>}
    ```

- **Output**

    ```
    {}
    ```

- **Errors**

    - the server can't send emails (no `smtp.host`)
    - the mail server failed

- **Description**

    Mails a link to `/reset-password/<token>` when the account exists, has an
    email and wasn't mailed in the last minute. The answer is the same in
    every case, so it doesn't show which accounts exist. The link works for
    `password_reset_expiry` seconds (an hour by default) and only once:
    the token is signed with the account's password salt and email, so a new
    password or email voids every open link.

## Password reset - step 2: checking the link
- **Request**

    `GET /password-reset/<token>`

- **Output**

    ```json5
    {"user": <user-name>}
    ```

- **Errors**

    - the link expired, was used or is broken

## Password reset - step 3: new password
- **Request**

    `POST /password-reset/<token>`

- **Input**

    ```json5
    {"password": <new-password>}
    ```

- **Output**

    ```json5
    {"user": <user-name>}
    ```

- **Errors**

    - the link expired, was used or is broken
    - the password doesn't match `password_regex`

- **Description**

    Sets the new password and ends all of the account's sign-ins. The client
    then signs in with the new password as usual.

## Listing snapshots
- **Request**

    `GET /snapshots/?offset=<initial-pos>&limit=<page-size>&query=<query>`

- **Output**

    A [paged search result resource](#paged-search-result), for which
    `<resource>` is a [snapshot resource](#snapshot).

- **Errors**

    - privileges are too low

- **Description**

    Lists recent resource snapshots.

    **Anonymous tokens**

    Not supported.

    **Named tokens**

    | `<key>`           | Description                                                      |
    | ----------------- | ---------------------------------------------------------------- |
    | `type`            | involving given resource type                                    |
    | `id`              | involving given resource id                                      |
    | `date`            | created at given date                                            |
    | `time`            | alias of `date`                                                  |
    | `operation`       | `modified`, `created`, `deleted` or `merged`                     |
    | `user`            | name of the user that created given snapshot (accepts wildcards) |

    **Sort style tokens**

    None. The snapshots are always sorted by creation time.

    **Special tokens**

    None.

## Getting global info
- **Request**

    `GET /info`

- **Output**

    ```json5
    {
        "version": <version>,  // e.g. "1.2.0"; null for a development build
        "itemCount": <item-count>,
        "diskUsage": <disk-usage>,  // in bytes, as the worker last counted it (null before the first count)
        "serverTime": <server-time>,
        "config": {
            "name": <site-name>,
            "userNameRegex": <user-name-regex>,
            "passwordRegex": <password-regex>,
            "contactEmail": <contact-email>,
            "canSendMails": <bool>,
            "passwordResetExpiry": <seconds a reset link works>,
            "tagNameRegex": <tag-name-regex>,
            "tagCategoryNameRegex": <tag-category-name-regex>,
            "defaultUserRank": <default-rank>,
            "trashDays": <trash-days>,
            "thumbnailSize": <thumbnail-size>,
            "privileges": <privileges>
        }
    }
    ```

    Without signing in, only what a sign-in page needs:

    ```json5
    {
        "registrationOpen": <bool>,
        "firstAccount": <bool>,  // there are no users yet
        "config": {
            "name": <site-name>,
            "userNameRegex": <user-name-regex>,
            "passwordRegex": <password-regex>,
            "contactEmail": <contact-email>,
            "canSendMails": <bool>,
            "passwordResetExpiry": <seconds a reset link works>
        }
    }
    ```

- **Description**

    Retrieves simple statistics. `<server-time>` is pretty much the same as the `Date`
    HTTP field, only formatted in a manner consistent with other dates. Values
    in `config` key are taken directly from the server config, with the
    exception of privilege array keys being converted to lower camel case to
    match the API convention. `<trash-days>` is how long an item stays in the
    Trash before it is deleted for good. `<thumbnail-size>` is the shorter
    side of item thumbnails in px (`thumbnails.item_size`); clients load
    `largeThumbnailUrl` when a tile needs more than that.

## Getting statistics
- **Request**

    `GET /stats`

- **Output**

    ```json5
    {
        "items": <item-count>,
        "addedThisWeek": <item-count>,  // today and the six days before
        "storage": <disk-usage>         // in bytes, as the worker last counted it (null before the first count)
    }
    ```

- **Errors**

    - privileges are too low (`stats:view`)

- **Description**

    Totals for the whole library, whoever asks, for dashboards such as
    Homepage. The item counts leave out the Trash. Days start at midnight in
    the time zone named by the `X-Timezone` header (an IANA name; UTC without
    it).

    An account with the `stats` rank can read this and
    [global info](#getting-global-info), but nothing in the library. It has to
    use basic authentication, because it can't create user tokens or sign in to
    the web client.

## Uploading temporary file

- **Request**

    `POST /uploads`

- **Files**

    - `content` - the content of the file to upload. Note that in this
      particular API, one can't use token-based uploads.

- **Output**

    ```json5
    {
        "token": <token>
    }
    ```

- **Errors**

    - privileges are too low

- **Description**

    Puts a file in temporary storage and assigns it a token that can be used in
    other requests. The files uploaded that way are deleted after a short while
    so clients shouldn't use it as a free upload service.

## Uploading temporary files from a URL

- **Request**

    `POST /uploads/from-url`

- **Input**

    ```json5
    {
        "url": <url>
    }
    ```

- **Output**

    ```json5
    {
        "files": [
            {
                "token":     <token>,
                "name":      <file-name>,
                "size":      <size-in-bytes>,
                "width":     <width>,
                "height":    <height>,
                "thumbnail": <data-url>,       // a small JPEG preview
                "site":      <site>,           // e.g. "danbooru", or null
                "tags":      [<tag1>, <tag2>], // with type prefixes
                "sources":   [<url1>, <url2>],
                "description": <text>          // artist's commentary or caption
            }
        ],
        "skipped": <count> // files that weren't images
    }
    ```

- **Errors**

    - the URL is neither an image nor a page gallery-dl supports
    - gallery-dl failed (the message says why)
    - privileges are too low (`uploads:create` and `uploads:create:from_url`)

- **Description**

    Runs gallery-dl on a post page (Danbooru, Gelbooru, Pixiv, X, ...) or
    downloads a plain image link, and puts each image in temporary storage
    like [uploading a temporary file](#uploading-temporary-file). Tags come
    with type prefixes (`artist:`, `series:`, `char:`, `meta:`), ready to
    pass to [creating item](#creating-item) with the token. At most
    `gallery_dl.max_files` images are taken from one URL.

## Getting gallery-dl status

- **Request**

    `GET /gallery-dl`

- **Output**

    ```json5
    {
        "version":       <version>,   // null when gallery-dl doesn't start
        "installed":     <where>,     // "volume", "pinned" or "system"
        "pinnedVersion": <version>,   // the copy built into the image
        "lastUpdate":    <time>,
        "lastCheck":     <time>,
        "lastError":     <message>,
        "autoUpdate":    <mode>,      // "off", "start" or "weekly"
        "updating":      <bool>,
        "configFile":    <path>       // gallery-dl's config.json (logins)
    }
    ```

- **Errors**

    - privileges are too low (`gallery_dl:manage`)

## Updating gallery-dl

- **Request**

    `POST /gallery-dl/update`

- **Input**

    ```json5
    {
        "version": <version> // optional; the newest by default
    }
    ```

- **Output**

    The [gallery-dl status](#getting-gallery-dl-status).

- **Errors**

    - pip failed or the new version doesn't start
    - an update is already running
    - privileges are too low (`gallery_dl:manage`)

- **Description**

    Installs gallery-dl into the update folder with pip and switches to it
    once it starts. The previous copy is kept until then.

## Getting server settings
- **Request**

    `GET /server-settings` (needs `server_settings:edit`)

- **Output**

    ```json5
    {
        "settings": {
            "name": {
                "value":      <value in use>,
                "configValue": <value in the config file>,
                "changed":    <true if changed in the app>,
                "updatedBy":  <name of who changed it, or null>,
                "updateTime": <when it was changed, or null>
            },
            "saucenao.api_key": {
                "value": {"set": true},
                "configValue": {"set": false},
                ...
            },
            ...
        }
    }
    ```

- **Description**

    The server settings administrators can change in the app, keyed by
    their path in the config file (e.g. `autotag.thresholds`). A value
    changed in the app wins over the config file until it is reset. Secrets
    (e.g. `saucenao.api_key`) are never sent back; they show only whether
    they are set.

    Backups add `backup.enabled` (bool), `backup.schedule`
    (`{"every": "day" | "week", "weekday": 0-6 (Monday is 0), "time":
    "HH:MM", "time_zone": <IANA name, e.g. "Europe/Warsaw">}`),
    `backup.keep` (`{"daily": 1-365, "weekly": 0-520, "monthly": 0-240}`)
    and `backup.copy_files` (bool). The backup folder (`backup.dir`) stays
    in the config file.

## Changing server settings
- **Request**

    `PATCH /server-settings` (needs `server_settings:edit`)

- **Input**

    ```json5
    {
        "<key>": <new value, or null to go back to the config file's value>,
        ...
    }
    ```

- **Output**

    The [server settings](#getting-server-settings).

- **Errors**

    - a key can't be changed in the app (config file only, or unknown)
    - a value is not valid; the error's `key` field names the setting
    - privileges are too low

- **Description**

    Every value is checked before any is saved. An app value replaces the
    whole value at its key (a list or map isn't merged with the file's).
    Changes apply right away in the server and the worker, with no restart.
    `pinako-admin --reset-settings [key]` removes app values from the
    command line.

    Keys that can be changed: `name`, `contact_email`,
    `allow_broken_uploads`, `webhooks` (General); `updates.check` (About); `import_folder.enabled`,
    `import_folder.similar` (`import` or `fail`), `import_folder.autotag`,
    `import_folder.saucenao`, `import_folder.user` (a user name, `""` for the
    first administrator), `gallery_dl.auto_update` (`off`, `start`,
    `weekly`), `gallery_dl.skip_tags`, `gallery_dl.include_meta`,
    `gallery_dl.import_description`, `downloads.name_format`, `trash_days`
    (1 to 365) (Import & downloads); `registration`, `default_rank`
    (`restricted` to `moderator`; never `administrator`) (Users);
    `autotag.thresholds` (`{general: {min, confirm}, character: {min,
    confirm}}`, 0 to 1, confirm not under min), `autotag.category_thresholds`
    (`{<category>: {min, confirm}}`), `autotag.allow`, `autotag.block` (tag
    or category names), `autotag.aliases` (`{<tagger tag>: <tag>}`; the
    target must match `tag_name_regex`), `saucenao.enabled`,
    `saucenao.api_key`, `saucenao.min_similarity`,
    `saucenao.confirm_similarity` (0 to 100, confirm not under min),
    `saucenao.daily_limit`, `saucenao.short_limit`, `saucenao.short_window`
    (Auto-tagging). The tagger model settings need a worker restart and stay
    in the config file.

    A new `saucenao.api_key` is checked with one test search (it counts
    against the daily quota) and saved only if SauceNAO accepts it; otherwise
    the error carries SauceNAO's message. An empty key removes it without a
    test.

## Previewing download file names
- **Request**

    `GET /server-settings/download-name-preview?format=<name-format>`
    (needs `server_settings:edit`)

- **Output**

    ```json5
    {
        "results": [{"id": <item id>, "name": <file name>}, ...]
    }
    ```

- **Description**

    The download names two items would get with the given
    `downloads.name_format`: the newest item with tags and the newest
    without (items with their own name are skipped). An unknown `{part}` or
    a character a file name can't hold is an error.

## Previewing a shorter Trash period
- **Request**

    `GET /server-settings/trash-preview?days=<days>` (needs `server_settings:edit`)

- **Output**

    ```json5
    {"count": <items in the Trash older than that>}
    ```

- **Description**

    How many items a `trash_days` of that many days would delete for good.
    The server removes them within a few minutes of the change.

## Getting maintenance status
- **Request**

    `GET /maintenance` (needs `maintenance:manage`)

- **Output**

    ```json5
    {
        "worker": {
            "online": <bool>,
            "lastSeen": <time>,
            "tagger": <tagger state>,
            "items": <item count>,
            "waiting": <jobs waiting or running>
        },
        "disk": {
            "total": <bytes>,           // null until the worker counted once
            "free": <bytes free on the disk of the data folder>,
            "areas": {"originals": <bytes>, "thumbnails": <bytes>,
                      "previews": <bytes>, "practice": <bytes>, "other": <bytes>},
            "countedAt": <time>,
            "counting": <bool>,         // a recount waits or runs
            "error": <message or null>, // the last count failed
            "trash": {"items": <count>, "size": <bytes>}
        },
        "thumbnails": {                 // the last rebuild, or null
            "total": <items>, "done": <count>, "failed": <count>,
            "cancelled": <count>, "waiting": <count>, "running": <bool>,
            "missingOnly": <bool>, "startTime": <time>, "user": <user name>
        },
        "notices": [{"kind": "worker" | "tagger" | "import_folder" | "backup",
                     "message": <text>, "since": <time or null>}]
    }
    ```

- **Description**

    Thumbnails count custom thumbnails too; Other is avatars and anything
    else in the data folder. Notices are problems with the worker itself,
    not with a job, and go away once fixed. Failed jobs are listed with
    [listing jobs](#listing-jobs).

## Counting disk space
- **Request**

    `POST /maintenance/disk-usage` (needs `maintenance:manage`)

- **Output**

    The [maintenance status](#getting-maintenance-status).

- **Description**

    Queues a recount of the data folder for the worker (it also counts once a
    day on its own). Asking again while one waits does nothing.

## Rebuilding thumbnails
- **Request**

    `POST /maintenance/thumbnails` with `{"missingOnly": <bool>}`, or
    `DELETE /maintenance/thumbnails` to cancel (need `maintenance:manage`)

- **Output**

    The [maintenance status](#getting-maintenance-status).

- **Description**

    Queues a low-priority thumbnail job for every item, Trash included, or
    with `missingOnly` only for items whose thumbnail file is missing or
    empty. Only one rebuild runs at a time. Cancelling stops the jobs still
    waiting; finished ones stay.

## Getting update status
- **Request**

    `GET /updates` (needs `updates:view`)

- **Output**

    ```json5
    {
        "enabled": <bool>,               // the updates.check setting
        "version": <version or null>,    // null for a development build
        "releaseTime": <time or null>,   // when this version came out
        "latest": <version or null>,     // null before the first check, or when turned off
        "missing": [{                    // newer versions, newest first
            "version": <version>,
            "time": <time>,
            "changes": [<text>, ...],
            "upgradeNotes": [<text>, ...]  // to do by hand before updating
        }],
        "checkedAt": <time or null>,     // the last check that worked
        "triedAt": <time or null>,       // the last check
        "error": <message or null>       // why the last check failed
    }
    ```

- **Description**

    Which version runs here and which newer ones are out, as the server's last
    check found them. While checks are turned on, the server asks GitHub for
    the public list of releases once a day. A development build never has
    missing versions.

## Checking for updates
- **Request**

    `POST /updates/check` (needs `updates:view`)

- **Output**

    The [update status](#getting-update-status).

- **Errors**

    - checks are turned off (`updates.check`)

- **Description**

    Asks GitHub right away. When GitHub can't be reached, the request still
    succeeds: `error` says why, and the last good answer stays.

## Getting backup status
- **Request**

    `GET /backups` (needs `backups:manage`)

- **Output**

    ```json5
    {
        "enabled": <bool>,
        "next": <time or null>,       // null while backups are off
        "retrying": <bool>,           // next is a retry after a failure
        "running": {                  // the backup waiting or running, or null
            "queued": <bool>,
            "step": "database" | "files" | "config" | "cleanup" | null,
            "done": <files copied>, "total": <files to copy>,
            "startTime": <time>, "manual": <bool>, "user": <user name>,
            "cancelling": <bool>
        },
        "lastRun": {                  // the last finished backup, or null
            "start": <time>, "end": <time>, "manual": <bool>, "user": <user name>,
            "outcome": "ok" | "failed" | "cancelled",
            "error": <message>,       // when failed
            "databaseSize": <bytes>, "filesCopied": <count>,
            "bytesCopied": <bytes>, "copiesDeleted": <count>,
            "filesDeleted": <count>   // when ok
        },
        "lastSuccess": <time or null>,
        "failingSince": <time or null>,
        "folder": {
            "hostPath": <path on the host, from MOUNT_BACKUP>,
            "defaultPath": <bool>,    // MOUNT_BACKUP isn't set
            "reachable": <bool>,
            "free": <bytes>, "used": <bytes used by backups>,
            "sameDisk": <bool>,       // on the data folder's disk
            "checkedAt": <time>
        },
        "copies": [{"name": <file name>, "time": <time>, "size": <bytes>,
                    "slots": ["daily" | "weekly" | "monthly", ...]}],
        "workerOnline": <bool>
    }
    ```

- **Description**

    The worker makes the backups and looks at the folder every 10 minutes;
    this only reads what it stored. Copies are newest first; `slots` says
    which keep setting holds each one (empty for the newest copy when no
    slot does).

## Backing up now
- **Request**

    `POST /backups` (needs `backups:manage`)

- **Output**

    The [backup status](#getting-backup-status).

- **Description**

    Queues a backup that runs before other waiting work. It also starts over
    in a backup folder that lost its `.pinako-backup` marker, which a
    scheduled backup refuses. Fails while a backup waits or runs.

## Cancelling a backup
- **Request**

    `DELETE /backups/running` (needs `backups:manage`)

- **Output**

    The [backup status](#getting-backup-status).

- **Description**

    A waiting backup is cancelled at once; a running one stops within a few
    seconds and leaves no half-made copy behind. Fails when none waits or
    runs.



# Resources

## User
**Description**

A single user.

**Structure**

```json5
{
    "version":           <version>,
    "name":              <name>,
    "email":             <email>,
    "rank":              <rank>,
    "lastLoginTime":     <last-login-time>,
    "creationTime":      <creation-time>,
    "avatarStyle":       <avatar-style>,
    "avatarUrl":         <avatar-url>,
    "uploadedItemCount": <uploaded-item-count>,
}
```

**Field meaning**
- `<version>`: resource version. See [versioning](#versioning).
- `<name>`: the user name.
- `<email>`: the user email. It is available only if the request is
  authenticated by the same user, or the authenticated user can change the
  email. If it's unavailable, the server returns `false`. If the user hasn't
  specified an email, the server returns `null`.
- `<rank>`: the user rank, which effectively affects their privileges.

    Possible values:

    - `"stats"`: only reads the [statistics](#getting-statistics)
    - `"restricted"`: restricted user
    - `"regular"`: regular user
    - `"power"`: power user
    - `"moderator"`: moderator
    - `"administrator"`: administrator

- `<last-login-time>`: the last login time, formatted as per RFC 3339.
- `<creation-time>`: the user registration time, formatted as per RFC 3339.
- `<avatarStyle>`: how to render the user avatar.

    Possible values:

    - `"gravatar"`: the user uses Gravatar.
    - `"manual"`: the user has uploaded a picture manually.

- `<avatarUrl>`: the URL to the avatar.
- `<uploaded-item-count>`: number of uploaded items.

## Micro user
**Description**

A [user resource](#user) stripped down to `name` and `avatarUrl` fields.

## User token
**Description**

A single user token.

**Structure**

```json5
{
    "user":           <user>,
    "token":          <token>,
    "note":           <token>,
    "enabled":        <enabled>,
    "expirationTime": <expiration-time>,
    "version":        <version>,
    "creationTime":   <creation-time>,
    "lastEditTime":   <last-edit-time>,
    "lastUsageTime":  <last-usage-time>,
    "userAgent":      <user-agent>,
    "lastIp":         <last-ip>,
    "current":        <current>
}
```

**Field meaning**
- `<user>`: micro user. See [micro user](#micro-user).
- `<token>`: the token that can be used to authenticate the user.
- `<note>`: a note that describes the token.
- `<enabled>`: whether the token is still valid for authentication.
- `<expiration-time>`: time when the token expires. It must include the timezone as per RFC 3339.
- `<version>`: resource version. See [versioning](#versioning).
- `<creation-time>`: time the user token was created, formatted as per RFC 3339.
- `<last-edit-time>`: time the user token was edited, formatted as per RFC 3339.
- `<last-usage-time>`: the last time this token was used, formatted as per RFC 3339. It is updated at most every 5 minutes. A token nobody used for `sign_in_days` (30 by default, in the server config) stops working and is removed.
- `<user-agent>`: the `User-Agent` of what made the token (the browser at sign-in), or null.
- `<last-ip>`: the address the token was last used from, or null. Behind Pinako's nginx, the last `X-Forwarded-For` entry.
- `<current>`: whether this is the token the request was made with.

## Tag category
**Description**

A single tag category. The primary purpose of tag categories is to distinguish
certain tag types (such as characters, media type etc.), which improves user
experience.

**Structure**

```json5
{
    "version": <version>,
    "name":    <name>,
    "color":   <color>,
    "usages":  <usages>,
    "order":   <order>,
    "default": <is-default>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<name>`: the category name.
- `<color>`: the category color.
- `<usages>`: how many tags is the given category used with.
- `<order>`: the order in which tags with this category are displayed, ascending.
- `<is-default>`: whether the tag category is the default one.

## Tag
**Description**

A single tag. Tags are used to let users search for items.

**Structure**

```json5
{
    "version":      <version>,
    "names":        <names>,
    "type":         <type>,
    "category":     <category>,
    "implications": <implications>,
    "suggestions":  <suggestions>,
    "creationTime": <creation-time>,
    "lastEditTime": <last-edit-time>,
    "usages":       <usage-count>,
    "description":  <description>,
    "links":        <links>,
    "coverItems":   <cover-items>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<names>`: a list of tag names (aliases). Tagging an item with any name will
  automatically assign the first name from this list.
- `<type>`: the built-in tag type, which can't be renamed or deleted. One of
  `"artist"`, `"series"`, `"character"`, `"general"` and `"meta"`; items
  list their tags in this order.
- `<category>`: the name of the custom category the tag belongs to. Only
  General tags have one; it's `null` for every other type.
- `<implications>`: a list of implied tags, serialized as [micro
  tag resource](#micro-tag). Editing the tags of several items, folder auto-tags
  and auto-tagging add them on the server; when editing one item, the web
  client adds them.
- `<suggestions>`: a list of suggested tags, serialized as [micro
  tag resource](#micro-tag). Suggested tags are shown to the user by the web
  client on usage.
- `<creation-time>`: time the tag was created, formatted as per RFC 3339.
- `<last-edit-time>`: time the tag was edited, formatted as per RFC 3339.
- `<usage-count>`: the number of items the tag was used in.
- `<description>`: the tag description (instructions how to use, history etc.)
  The client should render is as Markdown.
- `<links>`: an ordered list of external links (e.g. an artist's Pixiv or X
  profile). Each one starts with `http://` or `https://`; at most 50, no
  duplicates. Changing them needs the `tags:edit:links` privilege.
- `<cover-items>`: up to 3 of the tag's newest items outside Trash, for
  cover images (the Artists page uses it), each as `{"id": <id>,
  "thumbnailUrl": <url>, "dominantColor": <color>}` (see [item](#item)).
  Empty when the user lacks the `items:list` privilege. Only worked out when
  asked for with `fields`, as it costs a query per tag.

## Micro tag
**Description**

A [tag resource](#tag) stripped down to `names`, `type`, `category` and
`usages` fields.

## Item
**Description**

One file together with its metadata posted to the site.

**Structure**

```json5
{
    "version":            <version>,
    "id":                 <id>,
    "creationTime":       <creation-time>,
    "lastEditTime":       <last-edit-time>,
    "name":               <name>,
    "sources":            [<source1>, <source2>],
    "description":        <description>,
    "type":               <type>,
    "checksum":           <checksum>,
    "checksumMD5":        <checksum-MD5>,
    "fileSize":           <file-size>,
    "canvasWidth":        <canvas-width>,
    "canvasHeight":       <canvas-height>,
    "contentUrl":         <content-url>,
    "previewUrl":         <preview-url>,
    "downloadName":       <download-name>,
    "thumbnailUrl":       <thumbnail-url>,
    "largeThumbnailUrl":  <large-thumbnail-url>,
    "tags":               <tags>,
    "notes":              <notes>,
    "user":               <user>,
    "tagCount":           <tag-count>,
    "noteCount":          <note-count>,
    "folders":            <folders>,
    "folderCount":        <folder-count>,
    "boards":             <boards>,
    "inbox":              <inbox>,
    "trashedTime":        <trashed-time>,
    "hasCustomThumbnail": <has-custom-thumbnail>,
    "thumbnailCrop":      <thumbnail-crop>,
    "colors":             <colors>,
    "dominantColor":      <dominant-color>,
    "mimeType":           <mime-type>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<id>`: the item identifier.
- `<creation-time>`: time the tag was created, formatted as per RFC 3339.
- `<last-edit-time>`: time the tag was edited, formatted as per RFC 3339.
- `<name>`: the item's name, or `null`. Uploads, the import folder and
  URL imports set it to the original file name without its extension; it
  can be renamed. Downloads use it as the file name when it is set.
- `<source1>`, `<source2>`: where the item came from, in the order they were
  added: links, or plain text such as a book and page. At most 100 sources of
  up to 2048 characters. Saving drops blank and repeated ones.
- `<description>`: optional free-text notes about the piece (plain text with
  line breaks), or `null`.
- `<type>`: the type of the item.

    Available values:

    - `"image"` - plain image.
    - `"animation"` - animated image (GIF).

- `<checksum>`: the SHA1 file checksum. Used in snapshots to signify changes of the
  item content.
- `<checksum-MD5>`: the MD5 file checksum.
- `<file-size>`: the size of the item content in bytes.
- `<canvas-width>` and `<canvas-height>`: the original width and height of the
  item content. For a Clip Studio file this is the canvas, which is twice the
  size of the preview it shows.
- `<content-url>`: where the item content is located: the original file,
  which for a drawing program's file (see `<mime-type>`) is not an image a
  browser can draw.
- `<preview-url>`: the image to draw for the item. The same as
  `<content-url>` for an image. For a drawing program's file it is the
  flattened image saved inside it, as a PNG. `null` when the file has no
  such image (a Photoshop file saved without Maximize Compatibility).
- `<download-name>`: a readable file name for downloading the item, e.g.
  `hiro_sato_rem_123.png`. It is the item's `name` plus the file extension
  when the item has a name; otherwise it is built from its artist and
  character tags (the pattern is `downloads.name_format` in the server
  config).
- `<thumbnail-url>`: where the item thumbnail is located: a still WebP of
  the first frame that keeps transparency, `thumbnails.item_size` px on the
  shorter side (600 by default). `null` for an item with no preview and no
  custom thumbnail, which clients draw as a placeholder. Its `?v=` query changes when the item's
  content or custom thumbnail does, so a cached copy is never shown.
- `<large-thumbnail-url>`: the same thumbnail at `thumbnails.item_large_size`
  px on the shorter side (1200 by default), for large tiles and high-DPI
  screens. Images smaller than that keep their own size.
- `<tags>`: list of tags the item is tagged with, serialized as [micro
  tag resource](#micro-tag) plus where the tag came from: `source`
  (`"manual"`, `"tagger"`, `"saucenao"` or `"gallery-dl"`), `confirmed`
  (`false` for low-confidence auto tags awaiting review) and `confidence`
  (0 to 1, `null` for manual tags).
- `<notes>`: a list of item annotations, serialized as list of [note
  resources](#note).
- `<user>`: who created the item, serialized as [micro user resource](#micro-user).
- `<tag-count>`: how many tags the item is tagged with
- `<note-count>`: how many notes the item has
- `<folders>`: the regular folders the item is filed in, serialized as
  [micro folder resources](#micro-folder).
- `<folder-count>`: how many folders the item is filed in.
- `<boards>`: the boards the item is on, as `{"id": <board-id>, "name":
  <board-name>}` objects sorted by name. An empty list for users without
  the `boards:list` privilege.
- `<inbox>`: whether the item is in the Inbox (new and not filed yet).
- `<trashed-time>`: when the item was moved to the Trash, or `null`.
- `<has-custom-thumbnail>`: whether the item uses custom thumbnail.
- `<thumbnail-crop>`: the square of the thumbnail that square tiles show, or
  `null` for the centre crop: `{"x": <x>, "y": <y>, "size": <size>}`, where
  `x` and `y` are the square's top-left corner as fractions of the
  thumbnail's width and height (0 to 1) and `size` is its side as a fraction
  of the thumbnail's shorter side (0.05 to 1). It is applied on screen to
  `thumbnailUrl` or `largeThumbnailUrl`; clients keep the square inside the
  image. Masonry and row layouts show the whole thumbnail.
- `<colors>`: the image's dominant colours (up to 8), most dominant first,
  as a list of `{"color": "#rrggbb", "ratio": <share>}`, where `ratio` is the
  share of the image the colour covers (0 to 1). Extracted on upload and when
  the content is replaced; `pinako-admin --extract-colors` fills them in for
  older items. Each also has `"primary": true|false`: a user marked it as a
  main colour of the item, so `color:` search and `sort:color` count it
  whatever share of the image it covers. When the content is replaced, a
  primary mark moves to the closest new colour if it is within a delta E of
  12, and is dropped otherwise.
- `<dominant-color>`: the most dominant of `<colors>` as `"#rrggbb"`, or
  `null` when the item has no colours yet. Clients fill a tile with it while
  the thumbnail loads.
- `<mime-type>`: subsidiary to `<type>`, used to tell exact content format;
  for instance `image/png` or `image/webp`. Drawing program files are
  accepted too, and their `<type>` is `"image"`: `image/vnd.adobe.photoshop`
  (`.psd`), `application/x-krita` (`.kra`), `image/openraster` (`.ora`) and
  `application/x-clip-studio-paint` (`.clip`). Pinako never draws their
  layers: previews, thumbnails, colours, auto tags and similar-image search
  all use the flattened image stored inside the file (a Clip Studio file's
  is half the canvas size). A file without one, or with a broken one, is
  refused, except a Photoshop file saved without Maximize Compatibility,
  which is kept with `previewUrl` `null`. The `ext:` search filter takes
  `psd`, `kra`, `ora` and `clip`.

## Micro item
**Description**

A [item resource](#item) stripped down to `id` and `thumbnailUrl` fields.

## Folder
**Description**

A folder of items, or a smart folder (a saved search). Folders nest; an item
can be in many folders. Smart folders sit in the folder tree too, at the top
level or inside a regular folder, but nothing can go inside a smart folder.
A smart folder always searches the whole library, wherever it sits. Boards
can be filed into regular folders (see the board's `folders`). Deleting a
folder deletes its subfolders and the smart folders inside it; items and
boards filed there stay.

**Structure**

```json5
{
    "version":      <version>,
    "id":           <id>,
    "parent":       <parent-id>,
    "kind":         <kind>,
    "name":         <name>,
    "description":  <description>,
    "position":     <position>,
    "query":        <query>,
    "sort":         <sort>,
    "icon":         <icon>,
    "color":        <color>,
    "itemCount":    <item-count>,
    "treeItemCount": <tree-item-count>,
    "coverItem":    <cover-item>,
    "autoTags":     <auto-tags>,
    "inheritedAutoTags": <inherited-auto-tags>,
    "creationTime": <creation-time>,
    "lastEditTime": <last-edit-time>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<id>`: the folder identifier.
- `<parent-id>`: the id of the parent folder, or `null` at the top level.
  Always a regular folder.
- `<kind>`: `"folder"` for a regular folder, `"smart"` for a smart folder.
- `<name>`: the folder name (not unique).
- `<description>`: optional notes, or `null`.
- `<position>`: the position among its siblings in the folder tree.
- `<query>`: a smart folder's search query (item search syntax); `null` for
  regular folders.
- `<sort>`: the default sort of the folder's items, as an item sort token
  such as `"file-size"` or `"date,asc"`, or `null`.
- `<icon>`: the name of the folder's icon, such as `"star"` (lower case
  letters, digits and dashes, at most 32 characters), or `null` for the
  default icon. The client decides which names it can draw and falls back to
  the default icon for others.
- `<color>`: the folder's colour as `"#rrggbb"` (stored lower case), or
  `null` for the default colour.
- `<item-count>`: number of items in a regular folder, leaving out the Trash;
  for a smart folder, the number of items its search finds (`null` if the
  search can't run).
- `<tree-item-count>`: number of items in a regular folder and all its
  subfolders, each item counted once, leaving out the Trash; `null` for smart
  folders.
- `<cover-item>`: the cover, serialized as [micro item](#micro-item): the
  chosen cover item, or else the most recently added item of a regular
  folder; `null` for an empty folder.
- `<auto-tags>`: the folder's own auto-tags as [micro tags](#micro-tag): items
  filed into the folder or its subfolders get them. Always empty for smart
  folders.
- `<inherited-auto-tags>`: auto-tags of the parent folders, nearest parent
  first, each with the [micro folder](#micro-folder) that sets it; tags the
  folder already has itself are left out.
- `<creation-time>`, `<last-edit-time>`: formatted as per RFC 3339.

## Micro folder
**Description**

A [folder resource](#folder) stripped down to `id`, `name`, `kind`, `icon`
and `color` fields.

## Board
**Description**

A mood board: a free-form canvas of references. Everyone with the board
privileges sees and edits every board.

**Structure**

```json5
{
    "version":      <version>,
    "id":           <id>,
    "name":         <name>,
    "elementCount": <element-count>,
    "itemCount":    <item-count>,
    "previewUrl":   <preview-url>,
    "creationTime": <creation-time>,
    "lastEditTime": <last-edit-time>,
    "doc":          <doc>,
    "items":        <items>,
    "folders":      <folders>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<id>`: the board identifier.
- `<name>`: the board name (not unique).
- `<element-count>`: number of elements on the board.
- `<item-count>`: number of different items on the board.
- `<preview-url>`: where to download the card picture, or `null`.
- `<creation-time>`, `<last-edit-time>`: formatted as per RFC 3339.
- `<doc>`: the [board document](#board-document).
- `<items>`: the items the document refers to, each with `id`, `name`,
  `type`, `mimeType`, `canvasWidth`, `canvasHeight`, `thumbnailUrl`,
  `largeThumbnailUrl`, `previewUrl`, `contentUrl`, `trashedTime`,
  `thumbnailCrop`, `inbox`, `downloadName` and `checksumMD5` (the same
  fields as an [item resource](#item)). Items that no longer exist are
  missing from the list.
- `<folders>`: the folders the board is filed in, as
  [micro folders](#micro-folder), oldest filing first. See
  [filing boards into folder](#filing-boards-into-folder).

## Board document
**Description**

What is on a board. The client defines the details; the server checks the
shape below and stores the rest as it is (at most 5 MB, 5000 elements).

**Structure**

```json5
{
    "background": <background>,
    "snap":       <snap>,
    "guides":     <guides>,
    "elements": [
        {
            "id":       <element-id>,
            "type":     <type>,
            "x":        <x>,
            "y":        <y>,
            "item":     <item-id>,  // items only
            ...
        }
    ]
}
```

**Field meaning**

- `<snap>`, `<guides>` (optional): booleans, whether dragged elements snap to
  the grid and to other elements' edges and centres. Other values are rejected.
- `<element-id>`: a unique string of at most 64 characters.
- `<type>`: `"item"`, `"text"`, `"path"`, `"shape"`, `"arrow"`,
  `"frame"`, `"group"` or `"palette"`.
- `<x>`, `<y>`: the element's position in board units, as numbers.
- `<item-id>`: the library item an `"item"` element shows.
- `flipX`, `flipY` (optional): booleans, true when the element is mirrored.
  `opacity` (optional): a number from 0 to 1, missing means opaque. Other
  values are rejected.
- `text` (optional, `"text"` elements): a string of at most 10000 characters.
- `points` (`"path"` and `"arrow"` elements): a flat list of numbers, x and y
  in turn: at least one point and at most 20000 for a stroke, exactly two
  (start and end) for an arrow. `start` and `end` (optional, arrows): the
  ids of the elements the arrow ends are attached to.
- `colors` (`"palette"` elements): a list of 1 to 10 colours, each a
  lower-case `"#rrggbb"` string, top to bottom. `codes` (optional, palettes):
  a boolean, false hides the hex codes on the bands.
- `name` (optional): a string of at most 128 characters, the label of a frame,
  group or palette.
- `locked`, `hidden` (optional): booleans. A locked element can't be selected
  or moved on the board; a hidden one is not drawn or exported. Both pass down
  to what is inside a frame or group.
- `parent` (optional): the id of the frame or group the element is in, which
  must be an element of the same board. A frame or group holds any element
  except a frame (frames don't nest); a group can itself be in a frame but not
  in another group. Anything else is rejected.
- Elements are in drawing order, the back one first. The other fields
  (`w`, `h`, `rotation`, `color`, ...) are the client's.

## Practice plan
**Description**

A saved drawing practice plan (the Custom session type): steps of poses and
breaks. Plans belong to one user. All endpoints need the `practice:use`
privilege.

**Structure**

```json5
{
    "version":      <version>,
    "id":           <id>,
    "name":         <name>,
    "steps":        <steps>,
    "creationTime": <creation-time>,
    "lastEditTime": <last-edit-time>
}
```

**Field meaning**

- `<version>`: resource version. See [versioning](#versioning).
- `<id>`: the plan identifier.
- `<name>`: the plan name, unique among the user's plans (ignoring case), at
  most 128 characters.
- `<steps>`: 1 to 50 steps, at least one of them poses. Each is either
  `{"type": "poses", "count": <count>, "seconds": <seconds>}` (1 to 1000
  poses, each shown for that many seconds) or
  `{"type": "break", "seconds": <seconds>}`. Times are whole seconds, 1 to
  86400. Other fields are dropped.
- `<creation-time>`, `<last-edit-time>`: formatted as per RFC 3339.

## Practice session
**Description**

A drawing practice session that was finished or stopped, kept in the user's
history. Sessions belong to one user. All endpoints need the `practice:use`
privilege.

**Structure**

```json5
{
    "id":           <id>,
    "startedAt":    <started-at>,
    "utcOffset":    <utc-offset>,
    "day":          <day>,
    "type":         <type>,
    "title":        <title>,
    "settings":     <settings>,
    "drawnSeconds": <drawn-seconds>,
    "poseCount":    <pose-count>,
    "peeks":        <peeks>,
    "poses":        <poses>,
    "drawings":     <drawings>
}
```

**Field meaning**

- `<id>`: the session identifier.
- `<started-at>`: when the session started, formatted as per RFC 3339.
- `<utc-offset>`: minutes the saving browser's local time was ahead of UTC.
- `<day>`: the local calendar day it started on, like `2026-12-09`. History
  and streaks count the session on this day.
- `<type>`: `classic`, `custom`, `relax` or `memory`.
- `<title>`: the text shown in the history, e.g. `Classic · 1 min`.
- `<settings>`: what the client sent to save (the settings it needs to start
  the session again). Not part of the list.
- `<drawn-seconds>`: seconds the drawn poses were on screen; breaks, pauses
  and the study time of memory poses don't count.
- `<pose-count>`: the number of drawn poses.
- `<peeks>`: times the image was peeked at while drawing from memory (memory
  sessions; 0 for the others).
- `<poses>`: the drawn poses in order, each
  `{"position": <n>, "itemId": <id-or-null>, "thumbnailUrl": <url-or-null>,
  "seconds": <seconds>, "flipped": <bool>}`. `itemId` and `thumbnailUrl` are
  null once the item is deleted.
- `<drawings>`: the user's drawings, as
  [practice drawing resources](#practice-drawing): those of poses in order,
  then the sketchbook pages.

## Practice drawing
**Description**

A picture of what the user drew in a practice session: of one pose, or a whole
sketchbook page. Drawings belong to the session's user and are not items of
the library. All endpoints need the `practice:use` privilege.

**Structure**

```json5
{
    "id":           <id>,
    "sessionId":    <session-id>,
    "position":     <position-or-null>,
    "url":          <url>,
    "thumbnailUrl": <thumbnail-url>,
    "width":        <width>,
    "height":       <height>,
    "creationTime": <creation-time>
}
```

**Field meaning**

- `<position-or-null>`: the `position` of the pose in its session, or null for
  a sketchbook page.
- `<url>`, `<thumbnail-url>`: where the WebP files are; both change when the
  picture is replaced or rotated.
- `<width>`, `<height>`: the size of the picture in pixels.
- `<creation-time>`: when the picture was added, formatted as per RFC 3339.

## Note
**Description**

A text annotation rendered on top of the item.

**Structure**

```json5
{
    "polygon": <list-of-points>,
    "text":    <text>,
}
```

**Field meaning**
- `<list-of-points>`: where to draw the annotation. Each point must have
  coordinates within 0 to 1. For example, `[[0,0],[0,1],[1,1],[1,0]]` will draw
  the annotation on the whole item, whereas `[[0,0],[0,0.5],[0.5,0.5],[0.5,0]]`
  will draw it inside the item's upper left quarter.
- `<text>`: the annotation text: plain text with line breaks, not blank, at
  most 1,000 characters.

## Snapshot
**Description**

A snapshot is a version of a database resource.

**Structure**

```json5
{
    "operation": <operation>,
    "type":      <resource-type>,
    "id":        <resource-id>,
    "user":      <issuer>,
    "data":      <data>,
    "time":      <time>
}
```

**Field meaning**

- `<operation>`: what happened to the resource.

    The value can be either of values below:

    - `"created"` - the resource has been created
    - `"modified"` - the resource has been modified
    - `"deleted"` - the resource has been deleted
    - `"merged"` - the resource has been merged to another resource

- `<resource-type>` and `<resource-id>`: the resource that was changed.

    The values are correlated as per table below:

    | `<resource-type>` | `<resource-id>`                 |
    | ----------------- | ------------------------------- |
    | `"tag"`           | first tag name at given time    |
    | `"tag_category"`  | tag category name at given time |
    | `"item"`          | item ID                         |

- `<issuer>`: a [micro user resource](#micro-user) representing the user who
    has made the change.

- `<data>`: the snapshot data, of which content depends on the `<operation>`.
   More explained later.

- `<time>`: when the snapshot was created (i.e. when the resource was changed),
  formatted as per RFC 3339.

**`<data>` field for creation snapshots**

The value can be either of structures below, depending on
`<resource-type>`:

- Tag category snapshot data (`<resource-type> = "tag_category"`)

    *Example*

    ```json5
    {
        "name":  "character",
        "color": "#FF0000",
        "default": false
    }
    ```

- Tag snapshot data (`<resource-type> = "tag"`)

    *Example*

    ```json5
    {
        "names":        ["tag1", "tag2", "tag3"],
        "category":     "plain",
        "implications": ["imp1", "imp2", "imp3"],
        "suggestions":  ["sug1", "sug2", "sug3"]
    }
    ```

- Item snapshot data (`<resource-type> = "item"`)

    *Example*

    ```json5
    {
        "sources": ["http://example.com/"],
        "checksum": "deadbeef",
        "tags": ["tag1", "tag2"],
        "notes": [<note1>, <note2>, <note3>]
    }
    ```

    `<note>`s are serialized the same way as [note resources](#note).

**`<data>` field for modification snapshots**

The value is a property-wise recursive diff between previous version of the
resource and its current version. Its structure is a `<dictionary-diff>` of
dictionaries as created by creation snapshots, which is described below.

`<primitive>`: any primitive (number or a string)

`<anything>`: any dictionary, list or primitive

`<dictionary-diff>`:

```json5
{
    "type": "object change",
    "value":
    {
        "property-of-any-type-1":
        {
            "type": "deleted property",
            "value": <anything>
        },
        "property-of-any-type-2":
        {
            "type": "added property",
            "value": <anything>
        },
        "primitive-property":
        {
            "type": "primitive change",
            "old-value": "<primitive>",
            "new-value": "<primitive>"
        },
        "list-property": <list-diff>,
        "dictionary-property": <dictionary-diff>
    }
}
```

`<list-diff>`:

```json5
{
    "type": "list change",
    "removed": [<anything>, <anything>],
    "added": [<anything>, <anything>]
}
```

Example - a diff for an item that has changed source and has one note added.
Note the similarities with the structure of item creation snapshots.

```json5
{
    "type": "object change",
    "value":
    {
        "sources":
        {
            "type": "list change",
            "removed": [],
            "added": ["new source"]
        },
        "notes":
        {
            "type": "list change",
            "removed": [],
            "added":
            [
                {"polygon": [[0, 0], [0, 1], [1, 1]], "text": "new note"}
            ]
        }
    }
}
```

Since the snapshot dictionaries structure is pretty immutable, you probably
won't see `added property` or `deleted property` around. This observation holds
true even if the way the snapshots are generated changes - Pinako stores
just the diffs rather than original snapshots, so it wouldn't be able to
generate a diff against an old version.

**`<data>` field for deletion snapshots**

Same as creation snapshot. In emergencies, it can be used to reconstruct
deleted entities. Please note that this does not constitute as means against
vandalism (it's still possible to cause chaos by mass editing - this should be
dealt with by configuring role privileges in the config) or replace database
backups.

**`<data>` field for merge snapshots**

A tuple containing 2 elements:

- resource type equivalent to `<resource-type>` of the target entity.
- resource ID euivalen to `<resource-id>` of the target entity.


## Unpaged search result
**Description**

A result of search operation that doesn't involve paging.

**Structure**

```json5
{
    "results": [
        <resource>,
        <resource>,
        <resource>
    ]
}
```

**Field meaning**
- `<resource>`: any resource - which exactly depends on the API call. For
  details on this field, check the documentation for given API call.

## Paged search result
**Description**

A result of search operation that involves paging.

**Structure**

```json5
{
    "query":    <query>,  // same as in input
    "offset":   <offset>, // same as in input
    "limit":    <page-size>,
    "total":    <total-count>,
    "results": [
        <resource>,
        <resource>,
        <resource>
    ]
}
```

**Field meaning**
- `<query>`: the query passed in the original request that contains standard
  [search query](#search).
- `<offset>`: the record starting offset, passed in the original request.
- `<page-size>`: number of records on one page.
- `<total-count>`: how many resources were found. To get the page count, divide
  this number by `<page-size>`.
- `<resource>`: any resource - which exactly depends on the API call. For
  details on this field, check the documentation for given API call.


## Image search result
**Description**

A result of reverse image search operation.

**Structure**

```json5
{
    "exactItem": <exact-item>,
    "similarItems": [
        {
            "distance": <distance>,
            "item": <similar-item>
        },
        {
            "distance": <distance>,
            "item": <similar-item>
        },
        ...
    ]
}
```

**Field meaning**
-  `exact-item`: a [item resource](#item) that is exact byte-to-byte duplicate
   of the input file. May be `null`.
- `<similar-item>`: a [item resource](#item) that isn't exact duplicate, but
   visually resembles the input file. For corrupted images, this list is
   empty.
- `<distance>`: distance from the original image (0..1). The lower this value
   is, the more similar the item is.

# Search

Search queries are built of tokens that are separated by spaces. Each token can
be of following form:

| Syntax            | Token type        | Description                                |
| ----------------- | ----------------- | ------------------------------------------ |
| `<value>`         | anonymous tokens  | basic filters                              |
| `<key>:<value>`   | named tokens      | advanced filters                           |
| `sort:<style>`    | sort style tokens | sort the results                           |
| `special:<value>` | special tokens    | filters usually tied to the logged in user |

Most of anonymous and named tokens support ranged and composite values that
take following form:

| `<value>` | Description                                           |
| --------- | ----------------------------------------------------- |
| `a,b,c`   | will show things that satisfy either `a`, `b` or `c`. |
| `1..`     | will show things that are equal to or greater than 1. |
| `..4`     | will show things that are equal to at most 4.         |
| `1..4`    | will show things that are equal to 1, 2, 3 or 4.      |

Ranged values can be also supplied by appending `-min` or `-max` to the key,
for example like this: `tag-count-min:4`.

Date/time values can be of following form:

- `today`
- `yesterday`
- `<n>d`: today and the `n - 1` days before it, e.g. `7d` for the last 7 days
- `this-year`
- `<year>`
- `<year>-<month>`
- `<year>-<month>-<day>`

Each value covers whole days, from midnight to the end of the day, in the
time zone named by the request's `X-Timezone` header (an IANA name such as
`Europe/Warsaw`). Without the header, or with a name the server doesn't
know, days are counted in UTC. Ranges take the start of their first value and
the end of their last, so `date:2026-03-01..2026-05-31` includes 31 May.

Some fields, such as user names, can take wildcards (`*`).

You can escape special characters such as `:` and `-` by prepending them with a
backslash: `\\`.

**Example**

Searching for items with following query:

    sea -tag-count:8.. type:anim uploader:Pirate

will show animations tagged as sea, that have at most seven tags, uploaded by
user Pirate.

Searching for items with `re:zero` will show an error message about unknown
named token.

Searching for items with `re\:zero` will show items tagged with `re:zero`.
