# Tech Stack
- Vercel for website hosting
- Supabase for database
- Docker for localhosting
- PWA Android app
    - use React Native in the frontend

---

# Planned Features

## Easy access
- website
- android app
- fast offline access with local storage
    - opt in to local device storage for android version
- export to pdf
- text based notes in-app

## Sharing Features
- users have friends
- recipes can be shared 
    - public recipes can be cloned
    - private recipes can be shared to friends
- users have profiles
    - request friend button
    - display public recipes
        - display public recipe books?
- request recipes (filter out malicious messages?)

## Recipe import

- accept url
    - website does automatic non-AI scraping
    - video just links to video
- accept pictures
    - easy display of pictures that contain the recipe

## AI Features

- bring your own api key to connect to a chatbot
    - make that easy for non-ai users?
- pre-written prompts and/or mcp for
    - AI transcribing for filling out a recipe
    - searching my recipes
        - search by ingredient, etc
    - ask about cooking tips and easy substitution

## Recipe features

### Recipe book views and filters

Views/recipe books inspired by obsidian bases style filtering

- recipe landing page is home page -> enter saved "recipe book" views
- make database views
    - views filter by tags
    - when adding recipes into views photo-album style, auto assign tags
- support temp filters as well as saved "recipe book" filters

### Recipe metadata - per user
- From the kitchen of tag
- mark as favorite
- mark as made
- Tags

### Recipe sections (user editable)
- original recipe link or picture
- time to make, prep, total, etc
- servings
- cover picture
- materials - optional
- ingredients
- instructions
- notes - optional
- nutritional info - optional
- pictures - optional

#### Tags
- Custom tags and default tags
- Default tags
    - Breakfast
    - Lunch
    - Dinner
    - Meal Prep
    - Snack
    - Dessert
- Custom tag examples 
    - holiday
    - chicken

---

# Possible Future Features

## App 
- desktop PWA app
- Apple phone and tablet app
- open multiple tabs in the app at a time
- link to other recipes on the app with buttons in notes or something

## Meal planning features
- search by ingredients
- AI suggests which meals to make based on 
    - time schedule
    - ingredients available
    - preferences
    - frozen vs fresh
- pantry 
- budgeting

## Sharing features
- followers, not just friends
- search public recipes
- rate public recipes

## Other
- Want-to-learn list
    - perhaps other notes and lists the user wants to jot things down in
- Automatic changeable serving size ingredient math 
- user guides for getting and adding your own api key

---

# Open Questions
- Free tier of database
    - how many images?
    - how many recipes?
    - how many users?
    - ask for donations? I don't really want to have subscription features
        - maybe you can have pretty colors if you donate

- handling images
    - how to not copy images when copying a recipe (to preserve space) but still keep references to important images for the sake of recipe integrity (cover pictures, picture of og recipe, etc)

- Local testing with docker?

- Handling supabase and vercel with claude
    - do they have mcps?
    - Do I need to do everything through the website GUI?

- Should I open source the whole thing????

- User Testing
    - will there be time?
    - what types of features do people really want?
    - do mock ups before testing on the real app?



---

# User Testing
- do mock ups
- 