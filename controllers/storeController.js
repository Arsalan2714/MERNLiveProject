const Home = require("../models/Home");
const User = require("../models/User");
const rootDir = require("../util/path-util");
const path = require("path");


exports.getIndex = (req, res, next) => {
  console.log('getIndex - Full session:', JSON.stringify(req.session, null, 2));
  console.log('getIndex - res.locals:', {
    isLoggedIn: res.locals.isLoggedIn,
    hasUser: !!res.locals.user
  });
  Home.find().then((registeredHomes) => {
    res.render("store/index", {
      homes: registeredHomes,
      pageTitle: "Tumahara airbnb",
      // These will be available via res.locals, but keeping for explicit override if needed
      isLoggedIn: res.locals.isLoggedIn,
      user: res.locals.user,
    });
  });
};

exports.getHomes = (req, res, next) => {
  Home.find().then((registeredHomes) => {
    res.render("store/homes", {
      homes: registeredHomes,
      pageTitle: "Tumahara airbnb",
      isLoggedIn: req.session.isLoggedIn,
      user: req.session.user,
    });
  });
};

exports.getFavourites = async (req, res, next) => {
  const userId = req.session.user._id;
  try {
    const user = await User.findById(userId).populate('favouriteHomes');
    res.render("store/favourites", {
      homes: user.favouriteHomes,
      pageTitle: "Favourites",
      isLoggedIn: req.session.isLoggedIn,
      user: req.session.user,
    });
  } catch (err) {
    console.log(err);
    res.redirect("/");
  }
};

exports.postAddFavourites = async (req, res, next) => {
  const homeId = req.body.id;
  const userId = req.session.user._id;

  try {
    const user = await User.findOne({_id: userId});
    if (!user.favouriteHomes.includes(homeId)) {
      user.favouriteHomes.push(homeId);
      await user.save();
    }
  } catch(err) {
    console.log(err);
  } finally {
    res.redirect("/favourites");
  }
};

exports.postRemoveFavourite = async (req, res, next) => {
  const homeId = req.params.homeId;
  const userId = req.session.user._id;

  try {
    const user = await User.findOne({_id: userId});
    // Remove the homeId from the favouriteHomes array
    user.favouriteHomes = user.favouriteHomes.filter(
      favId => favId.toString() !== homeId
    );
    await user.save();
    res.redirect("/favourites");
  } catch (error) {
    console.log("Error while remove from favourites ", error);
    res.redirect("/favourites");
  }
};

exports.getHomeDetails = (req, res, next) => {
  const homeId = req.params.homeIdentity;
  Home.findById(homeId).then((home) => {
    if (!home) {
      console.log("Home not found");
      return res.redirect("/homes");
    }
    res.render("store/home-detail", {
      home: home,
      pageTitle: "Home Detail",
      isLoggedIn: req.session.isLoggedIn,
      user: req.session.user,
    });
  });
};

exports.getRules = (req, res, next) => {
   //const houseId = req.params.houseId;
   const rulesFileName = 'airbnbRules.pdf';
   const filePath = path.join(rootDir, 'rules', rulesFileName);
   //res.sendFile(filePath);
   res.download(filePath, "Rules.pdf");
}